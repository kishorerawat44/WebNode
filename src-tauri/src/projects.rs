//! Project file I/O for the NODEWEB desktop shell (Milestone 3.1R).
//!
//! Security boundary (docs/TECHNICAL_DECISIONS.md TD-018):
//!
//! * The webview has **no general filesystem permission** — no fs plugin
//!   and no fs scope. Every project read/write goes through the commands in
//!   this module.
//! * A path may be read or written only if it is *authorized*: either the
//!   user picked it in a native dialog during this session, or it is listed
//!   in the app-owned recent-projects index. The index lives in the app data
//!   directory, is written only by this module, and only ever records paths
//!   that were authorized — so it can only contain dialog-picked files.
//! * Paths must be absolute, valid UTF-8, and name a `*.json` file. All
//!   joining is done with `PathBuf` (never string concatenation), which is
//!   correct for Windows (`C:\…`, `\\server\share\…`) and POSIX paths.
//! * Writes are atomic: data is written to a sibling temp file, flushed to
//!   disk, then renamed over the target, so a crash never truncates a file.

use std::collections::HashSet;
use std::ffi::OsString;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use rfd::AsyncFileDialog;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State, WebviewWindow};

/// Maximum project file size accepted for reading (64 MiB).
pub const MAX_PROJECT_BYTES: u64 = 64 * 1024 * 1024;
/// Suffix appended when a save dialog returns a name without `.json`.
pub const PROJECT_SUFFIX: &str = ".nodeweb.json";
/// Recent-projects index file name inside the app data directory.
pub const INDEX_FILE_NAME: &str = "recent-projects.json";
/// Maximum number of recent projects remembered.
pub const MAX_RECENT: usize = 50;

/// Error kinds shared with the web layer (`PersistenceErrorKind` in
/// src/core/persistence/errors.ts). Serialized as snake_case strings.
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ErrorKind {
    NotFound,
    PermissionDenied,
    InvalidPath,
    Forbidden,
    TooLarge,
    Io,
}

/// Command error payload: `{ "kind": "...", "message": "..." }`.
#[derive(Debug, Serialize)]
pub struct ProjectError {
    pub kind: ErrorKind,
    pub message: String,
}

impl ProjectError {
    pub fn new(kind: ErrorKind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
        }
    }

    pub fn from_io(err: &io::Error, path: &Path) -> Self {
        let kind = match err.kind() {
            io::ErrorKind::NotFound => ErrorKind::NotFound,
            io::ErrorKind::PermissionDenied => ErrorKind::PermissionDenied,
            _ => ErrorKind::Io,
        };
        Self::new(kind, format!("{} ({})", err, path.display()))
    }
}

pub type ProjectResult<T> = Result<T, ProjectError>;

/// Paths the user has granted access to in this session (via dialogs or
/// the recent-projects index).
#[derive(Default)]
pub struct AuthorizedPaths(Mutex<HashSet<PathBuf>>);

impl AuthorizedPaths {
    pub fn grant(&self, path: &Path) {
        if let Ok(mut set) = self.0.lock() {
            set.insert(path.to_path_buf());
        }
    }

    pub fn contains(&self, path: &Path) -> bool {
        self.0
            .lock()
            .map(|set| set.contains(path))
            .unwrap_or(false)
    }
}

/// One entry of the recent-projects index (camelCase over IPC/JSON).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecentProject {
    pub id: String,
    pub name: String,
    pub path: String,
    /// Last saved time (epoch ms, as written by the web layer).
    pub modified: f64,
}

/* ------------------------------------------------------------------ */
/* Pure helpers (unit-tested below)                                   */
/* ------------------------------------------------------------------ */

fn is_json_file_name(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .map(|name| name.to_ascii_lowercase().ends_with(".json"))
        .unwrap_or(false)
}

/// Validate a path received from the web layer: non-empty, no NUL bytes,
/// absolute, and naming a `*.json` file.
pub fn validate_project_path(raw: &str) -> ProjectResult<PathBuf> {
    if raw.trim().is_empty() || raw.contains('\0') {
        return Err(ProjectError::new(ErrorKind::InvalidPath, "The project path is empty or malformed."));
    }
    let path = PathBuf::from(raw);
    if !path.is_absolute() {
        return Err(ProjectError::new(
            ErrorKind::InvalidPath,
            format!("The project path must be absolute: {raw}"),
        ));
    }
    if !is_json_file_name(&path) {
        return Err(ProjectError::new(
            ErrorKind::InvalidPath,
            format!("NODEWEB project files must end in .json: {raw}"),
        ));
    }
    Ok(path)
}

/// Append `.nodeweb.json` when a save dialog returned a name without a
/// `.json` extension (some platforms do not add the filter's extension).
pub fn with_project_suffix(path: PathBuf) -> PathBuf {
    if is_json_file_name(&path) {
        return path;
    }
    let mut os: OsString = path.into_os_string();
    os.push(PROJECT_SUFFIX);
    PathBuf::from(os)
}

/// Convert a path to a UTF-8 string for the web layer, rejecting paths that
/// are not valid UTF-8 (they could not round-trip back to the same file).
pub fn path_to_string(path: &Path) -> ProjectResult<String> {
    path.to_str().map(str::to_owned).ok_or_else(|| {
        ProjectError::new(
            ErrorKind::InvalidPath,
            format!("The path contains characters NODEWEB cannot handle: {}", path.display()),
        )
    })
}

/// Read a project file, refusing directories and oversized files.
pub fn read_project(path: &Path) -> ProjectResult<String> {
    let meta = fs::metadata(path).map_err(|err| ProjectError::from_io(&err, path))?;
    if !meta.is_file() {
        return Err(ProjectError::new(
            ErrorKind::InvalidPath,
            format!("Not a file: {}", path.display()),
        ));
    }
    if meta.len() > MAX_PROJECT_BYTES {
        return Err(ProjectError::new(
            ErrorKind::TooLarge,
            format!("{} is larger than 64 MB", path.display()),
        ));
    }
    fs::read_to_string(path).map_err(|err| ProjectError::from_io(&err, path))
}

/// Atomically write `contents` to `path`: temp file in the same folder,
/// flush to disk, rename over the target. The folder must already exist.
pub fn write_atomic(path: &Path, contents: &[u8]) -> ProjectResult<()> {
    let parent = path
        .parent()
        .filter(|dir| !dir.as_os_str().is_empty())
        .ok_or_else(|| {
            ProjectError::new(
                ErrorKind::InvalidPath,
                format!("No parent folder for {}", path.display()),
            )
        })?;
    if !parent.is_dir() {
        return Err(ProjectError::new(
            ErrorKind::NotFound,
            format!("The folder does not exist: {}", parent.display()),
        ));
    }
    let file_name = path.file_name().ok_or_else(|| {
        ProjectError::new(ErrorKind::InvalidPath, format!("No file name in {}", path.display()))
    })?;
    let mut tmp_name = OsString::from(".");
    tmp_name.push(file_name);
    tmp_name.push(".nodeweb-tmp");
    let tmp = parent.join(tmp_name);

    let result = (|| -> io::Result<()> {
        let mut file = fs::File::create(&tmp)?;
        file.write_all(contents)?;
        file.sync_all()?;
        drop(file);
        // Replaces an existing target on POSIX and Windows.
        fs::rename(&tmp, path)
    })();

    if let Err(err) = result {
        let _ = fs::remove_file(&tmp);
        return Err(ProjectError::from_io(&err, path));
    }
    Ok(())
}

/// Read the recent-projects index. A missing or corrupt index is treated as
/// empty (it is a convenience list; project files are never affected).
pub fn read_index(index_path: &Path) -> Vec<RecentProject> {
    match fs::read_to_string(index_path) {
        Ok(text) => serde_json::from_str::<Vec<RecentProject>>(&text).unwrap_or_default(),
        Err(_) => Vec::new(),
    }
}

/// Insert or move `entry` to the front of the list (deduplicated by path),
/// keeping at most `MAX_RECENT` entries.
pub fn upsert_recent(entries: &mut Vec<RecentProject>, entry: RecentProject) {
    entries.retain(|existing| existing.path != entry.path);
    entries.insert(0, entry);
    entries.truncate(MAX_RECENT);
}

/// Write the index atomically, creating the app data folder if needed.
pub fn write_index(index_path: &Path, entries: &[RecentProject]) -> ProjectResult<()> {
    if let Some(dir) = index_path.parent() {
        fs::create_dir_all(dir).map_err(|err| ProjectError::from_io(&err, dir))?;
    }
    let json = serde_json::to_vec_pretty(entries)
        .map_err(|err| ProjectError::new(ErrorKind::Io, err.to_string()))?;
    write_atomic(index_path, &json)
}

/* ------------------------------------------------------------------ */
/* App-handle helpers                                                 */
/* ------------------------------------------------------------------ */

fn index_path(app: &AppHandle) -> ProjectResult<PathBuf> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join(INDEX_FILE_NAME))
        .map_err(|err| ProjectError::new(ErrorKind::Io, format!("App data folder unavailable: {err}")))
}

/// Allow access when the path was picked in this session or is listed in
/// the recent-projects index (granting it for the rest of the session).
fn ensure_permitted(app: &AppHandle, auth: &AuthorizedPaths, path: &Path) -> ProjectResult<()> {
    if auth.contains(path) {
        return Ok(());
    }
    let known = read_index(&index_path(app)?)
        .iter()
        .any(|entry| Path::new(&entry.path) == path);
    if known {
        auth.grant(path);
        return Ok(());
    }
    Err(ProjectError::new(
        ErrorKind::Forbidden,
        format!("Access to {} has not been granted", path.display()),
    ))
}

/// Native file dialog parented to the calling window, so it is modal to the
/// app on every platform.
fn project_dialog(window: &WebviewWindow, title: &str) -> AsyncFileDialog {
    AsyncFileDialog::new()
        .set_title(title)
        .add_filter("NODEWEB Project", &["json"])
        .set_parent(window)
}

/* ------------------------------------------------------------------ */
/* Commands                                                           */
/* ------------------------------------------------------------------ */

// All commands are `async`: Tauri runs synchronous commands on the main
// thread, where a blocking native dialog or a large file read would stall
// the UI. rfd's async dialogs run off-thread on Windows/Linux and dispatch
// to the main thread themselves on macOS. (Async commands that borrow
// `State` must return `Result`, which all of these do.)

/// Native "Open…" dialog. Returns the chosen path (now authorized) or null.
#[tauri::command]
pub async fn pick_open_project(
    window: WebviewWindow,
    auth: State<'_, AuthorizedPaths>,
) -> ProjectResult<Option<String>> {
    let Some(picked) = project_dialog(&window, "Open NODEWEB project").pick_file().await else {
        return Ok(None);
    };
    let as_string = path_to_string(picked.path())?;
    let path = validate_project_path(&as_string)?;
    auth.grant(&path);
    Ok(Some(as_string))
}

/// Native "Save As…" dialog (folder + file name). Returns the chosen path
/// (with `.nodeweb.json` appended if needed, now authorized) or null.
#[tauri::command]
pub async fn pick_save_project(
    window: WebviewWindow,
    auth: State<'_, AuthorizedPaths>,
    suggested_name: String,
) -> ProjectResult<Option<String>> {
    let Some(picked) = project_dialog(&window, "Save NODEWEB project")
        .set_file_name(suggested_name)
        .save_file()
        .await
    else {
        return Ok(None);
    };
    let path = with_project_suffix(picked.path().to_path_buf());
    let as_string = path_to_string(&path)?;
    let path = validate_project_path(&as_string)?;
    auth.grant(&path);
    Ok(Some(as_string))
}

#[tauri::command]
pub async fn read_project_file(
    app: AppHandle,
    auth: State<'_, AuthorizedPaths>,
    path: String,
) -> ProjectResult<String> {
    let path = validate_project_path(&path)?;
    ensure_permitted(&app, &auth, &path)?;
    read_project(&path)
}

#[tauri::command]
pub async fn write_project_file(
    app: AppHandle,
    auth: State<'_, AuthorizedPaths>,
    path: String,
    contents: String,
) -> ProjectResult<()> {
    let path = validate_project_path(&path)?;
    ensure_permitted(&app, &auth, &path)?;
    write_atomic(&path, contents.as_bytes())
}

#[tauri::command]
pub async fn list_recent_projects(app: AppHandle) -> ProjectResult<Vec<RecentProject>> {
    Ok(read_index(&index_path(&app)?))
}

/// Record a project in the recent list. Only authorized paths can be
/// recorded, so the index never contains a path the user did not pick.
#[tauri::command]
pub async fn record_recent_project(
    app: AppHandle,
    auth: State<'_, AuthorizedPaths>,
    entry: RecentProject,
) -> ProjectResult<()> {
    let path = validate_project_path(&entry.path)?;
    ensure_permitted(&app, &auth, &path)?;
    let index = index_path(&app)?;
    let mut entries = read_index(&index);
    upsert_recent(&mut entries, entry);
    write_index(&index, &entries)
}

/// Remove a project from the recent list. The project file is untouched.
#[tauri::command]
pub async fn forget_recent_project(app: AppHandle, path: String) -> ProjectResult<()> {
    let index = index_path(&app)?;
    let mut entries = read_index(&index);
    entries.retain(|entry| entry.path != path);
    write_index(&index, &entries)
}

/* ------------------------------------------------------------------ */
/* Tests (run with `cargo test` in src-tauri)                          */
/* ------------------------------------------------------------------ */

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    /// A fresh, unique temp directory per test (no extra crates).
    fn temp_dir(name: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!("nodeweb-test-{name}-{}-{nanos}", std::process::id()));
        fs::create_dir_all(&dir).expect("create temp dir");
        dir
    }

    fn entry(path: &str) -> RecentProject {
        RecentProject {
            id: path.to_owned(),
            name: "P".to_owned(),
            path: path.to_owned(),
            modified: 1.0,
        }
    }

    #[test]
    fn rejects_empty_relative_and_non_json_paths() {
        assert_eq!(validate_project_path("").unwrap_err().kind, ErrorKind::InvalidPath);
        assert_eq!(validate_project_path("   ").unwrap_err().kind, ErrorKind::InvalidPath);
        assert_eq!(validate_project_path("a\0b.json").unwrap_err().kind, ErrorKind::InvalidPath);
        assert_eq!(validate_project_path("relative/p.json").unwrap_err().kind, ErrorKind::InvalidPath);
        let dir = temp_dir("nonjson");
        let txt = dir.join("p.txt");
        assert_eq!(
            validate_project_path(txt.to_str().unwrap()).unwrap_err().kind,
            ErrorKind::InvalidPath
        );
    }

    #[test]
    fn accepts_absolute_json_paths() {
        let dir = temp_dir("valid");
        let path = dir.join("My Site.nodeweb.json");
        assert_eq!(validate_project_path(path.to_str().unwrap()).unwrap(), path);
        let upper = dir.join("UPPER.JSON");
        assert!(validate_project_path(upper.to_str().unwrap()).is_ok());
    }

    #[cfg(windows)]
    #[test]
    fn handles_windows_paths() {
        assert!(validate_project_path(r"C:\Users\Ana\Documents\Site.nodeweb.json").is_ok());
        assert!(validate_project_path(r"\\server\share\Site.nodeweb.json").is_ok());
        assert_eq!(
            validate_project_path(r"Documents\Site.nodeweb.json").unwrap_err().kind,
            ErrorKind::InvalidPath
        );
        let joined = Path::new(r"C:\Users\Ana").join("Site.nodeweb.json");
        assert_eq!(joined, PathBuf::from(r"C:\Users\Ana\Site.nodeweb.json"));
    }

    #[test]
    fn appends_project_suffix_only_when_missing() {
        let dir = temp_dir("suffix");
        assert_eq!(with_project_suffix(dir.join("Site")), dir.join("Site.nodeweb.json"));
        assert_eq!(with_project_suffix(dir.join("Site.json")), dir.join("Site.json"));
        assert_eq!(
            with_project_suffix(dir.join("Site.nodeweb.json")),
            dir.join("Site.nodeweb.json")
        );
    }

    #[test]
    fn writes_atomically_and_round_trips() {
        let dir = temp_dir("write");
        let path = dir.join("p.nodeweb.json");
        write_atomic(&path, b"{\"a\":1}").expect("first write");
        assert_eq!(read_project(&path).unwrap(), "{\"a\":1}");
        write_atomic(&path, b"{\"a\":2}").expect("overwrite");
        assert_eq!(read_project(&path).unwrap(), "{\"a\":2}");
        // No temp file is left behind.
        let leftovers: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .filter_map(Result::ok)
            .filter(|e| e.file_name().to_string_lossy().ends_with(".nodeweb-tmp"))
            .collect();
        assert!(leftovers.is_empty());
    }

    #[test]
    fn write_into_missing_folder_is_not_found() {
        let dir = temp_dir("missing");
        let path = dir.join("does-not-exist").join("p.nodeweb.json");
        assert_eq!(write_atomic(&path, b"{}").unwrap_err().kind, ErrorKind::NotFound);
    }

    #[test]
    fn read_errors_are_classified() {
        let dir = temp_dir("read");
        assert_eq!(
            read_project(&dir.join("absent.nodeweb.json")).unwrap_err().kind,
            ErrorKind::NotFound
        );
        assert_eq!(read_project(&dir).unwrap_err().kind, ErrorKind::InvalidPath);
        let big = dir.join("big.nodeweb.json");
        let file = fs::File::create(&big).unwrap();
        file.set_len(MAX_PROJECT_BYTES + 1).unwrap();
        assert_eq!(read_project(&big).unwrap_err().kind, ErrorKind::TooLarge);
    }

    #[cfg(unix)]
    #[test]
    fn permission_denied_is_classified() {
        use std::os::unix::fs::PermissionsExt;
        let dir = temp_dir("perm");
        let locked = dir.join("locked");
        fs::create_dir_all(&locked).unwrap();
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o500)).unwrap();
        let result = write_atomic(&locked.join("p.nodeweb.json"), b"{}");
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o700)).unwrap();
        // Root ignores directory permissions; only assert when it applies.
        if let Err(err) = result {
            assert_eq!(err.kind, ErrorKind::PermissionDenied);
        }
    }

    #[test]
    fn recent_index_upserts_dedupes_and_truncates() {
        let mut entries = vec![entry("/a.json"), entry("/b.json")];
        upsert_recent(&mut entries, entry("/b.json"));
        assert_eq!(entries.iter().map(|e| e.path.as_str()).collect::<Vec<_>>(), ["/b.json", "/a.json"]);
        for i in 0..(MAX_RECENT + 5) {
            upsert_recent(&mut entries, entry(&format!("/p{i}.json")));
        }
        assert_eq!(entries.len(), MAX_RECENT);
    }

    #[test]
    fn index_round_trips_and_tolerates_corruption() {
        let dir = temp_dir("index");
        let index = dir.join("nested").join(INDEX_FILE_NAME);
        assert!(read_index(&index).is_empty());
        write_index(&index, &[entry("/a.json")]).expect("write index");
        assert_eq!(read_index(&index), vec![entry("/a.json")]);
        fs::write(&index, b"not json").unwrap();
        assert!(read_index(&index).is_empty());
    }

    #[test]
    fn errors_serialize_with_snake_case_kinds() {
        let value = serde_json::to_value(ProjectError::new(ErrorKind::PermissionDenied, "x")).unwrap();
        assert_eq!(value["kind"], "permission_denied");
        assert_eq!(value["message"], "x");
    }

    #[test]
    fn authorized_paths_grant_and_check() {
        let auth = AuthorizedPaths::default();
        let path = temp_dir("auth").join("p.nodeweb.json");
        assert!(!auth.contains(&path));
        auth.grant(&path);
        assert!(auth.contains(&path));
    }
}
