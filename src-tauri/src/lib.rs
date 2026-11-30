//! NODEWEB desktop shell (Phase 3 — Milestone 3.1R).
//!
//! The Tauri 2.13 window hosts the React application. Project file I/O is
//! provided by the app commands in [`projects`] — the webview has no
//! general filesystem permission (see TD-018 in docs/TECHNICAL_DECISIONS.md).
//! No application logic lives here; all state flows through the document
//! model in the web layer.

mod projects;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(projects::AuthorizedPaths::default())
        .invoke_handler(tauri::generate_handler![
            projects::pick_open_project,
            projects::pick_save_project,
            projects::read_project_file,
            projects::write_project_file,
            projects::list_recent_projects,
            projects::record_recent_project,
            projects::forget_recent_project,
        ])
        .run(tauri::generate_context!())
        .expect("error while running NODEWEB");
}
