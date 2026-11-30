//! NODEWEB desktop shell (Phase 3 — Milestone 3.1).
//!
//! The Tauri 2.13 window hosts the React application and provides the
//! filesystem + native file dialog capabilities used by the persistence
//! backend (project create/open/save/save-as). No application logic
//! lives here; all state flows through the document model in the web
//! layer.

use rfd::FileDialog;

/// Native "open file" dialog. Returns the chosen file path, or null when
/// the user cancels. `filters` is a list of `[name, [extensions]]`.
#[tauri::command]
fn open_dialog(filters: Option<Vec<(String, Vec<String>)>>) -> Option<String> {
    let mut dialog = FileDialog::new().set_title("Open NODEWEB project");
    if let Some(filters) = filters {
        for (name, extensions) in filters {
            dialog = dialog.add_filter(&name, &extensions);
        }
    }
    dialog.pick_file().map(|path| path.to_string_lossy().into_owned())
}

/// Native "save file" dialog. Returns the chosen path, or null when the
/// user cancels.
#[tauri::command]
fn save_dialog(suggested_name: String) -> Option<String> {
    FileDialog::new()
        .set_title("Save NODEWEB project")
        .set_file_name(&suggested_name)
        .save_file()
        .map(|path| path.to_string_lossy().into_owned())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![open_dialog, save_dialog])
        .run(tauri::generate_context!())
        .expect("error while running NODEWEB");
}
