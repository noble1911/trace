use super::*;

/// The parts of GitHub's answer that matter, among some that don't.
fn body(tag: &str, assets: &[&str]) -> String {
    serde_json::json!({
        "id": 1,
        "tag_name": tag,
        "html_url": format!("https://github.com/noble1911/trace/releases/tag/{tag}"),
        "draft": false,
        "prerelease": false,
        "author": { "login": "someone" },
        "assets": assets.iter().map(|name| serde_json::json!({
            "name": name,
            "size": 9,
            "browser_download_url": "https://example.com",
        })).collect::<Vec<_>>(),
        "body": "Notes",
    })
    .to_string()
}

fn apk(tag: &str) -> String {
    body(tag, &["latest.json", &format!("trace-{tag}-android.apk")])
}

struct Folder(std::path::PathBuf);

impl Folder {
    fn new() -> Self {
        Self(std::env::temp_dir().join(format!("trace-newer-{}", uuid::Uuid::new_v4())))
    }
    fn file(&self) -> std::path::PathBuf {
        self.0.join("newer.json")
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn versions_are_compared_as_numbers() {
    assert!(is_newer("0.19.0", "0.18.2"));
    assert!(is_newer("0.10.0", "0.9.9"));
    assert!(is_newer("1.0.0", "1.0.0-beta.2"));
    assert!(!is_newer("0.18.2", "0.18.2"));
    assert!(!is_newer("0.18.1", "0.18.2"));
    assert!(!is_newer("nightly", "0.18.2"));
    assert!(!is_newer("0.19.0", "dev"));
}

#[test]
fn a_release_counts_once_its_apk_is_there() {
    assert_eq!(
        with_apk(&apk("v0.19.0")),
        Some(Newer {
            version: "0.19.0".into(),
            page: "https://github.com/noble1911/trace/releases/tag/v0.19.0".into(),
        })
    );
    assert_eq!(with_apk(&body("v0.19.0", &["latest.json"])), None);
    // Another version's APK isn't this one's.
    let other = body("v0.19.0", &["trace-v0.18.0-android.apk"]);
    assert_eq!(with_apk(&other), None);
}

#[test]
fn an_answer_that_isnt_a_release_of_ours_is_nothing() {
    assert_eq!(with_apk("<html>"), None);
    assert_eq!(with_apk(r#"{"message":"API rate limit exceeded"}"#), None);
    let elsewhere = apk("v0.19.0").replace("github.com/noble1911", "github.com/other");
    assert_eq!(with_apk(&elsewhere), None);
}

#[test]
fn github_is_asked_once_a_day_and_the_answer_kept() {
    let folder = Folder::new();
    let file = folder.file();
    let now = 100 * DAY;
    let found = check(&file, "0.18.2", now, || Some(apk("v0.19.0")));
    assert_eq!(found.expect("newer").version, "0.19.0");

    let never = || -> Option<String> { panic!("asked again") };
    let found = check(&file, "0.18.2", now + DAY - 1, never);
    assert_eq!(found.expect("kept").version, "0.19.0");
    // Updated since: nothing to say, without asking.
    assert_eq!(check(&file, "0.19.0", now + 1, never), None);

    let found = check(&file, "0.18.2", now + DAY, || Some(apk("v0.20.0")));
    assert_eq!(found.expect("newer still").version, "0.20.0");
}

#[test]
fn a_failure_waits_a_day_too_and_keeps_what_was_known() {
    let folder = Folder::new();
    let file = folder.file();
    let now = 100 * DAY;
    assert_eq!(check(&file, "0.18.2", now, || None), None);
    let never = || -> Option<String> { panic!("asked again") };
    assert_eq!(check(&file, "0.18.2", now + 1, never), None);

    check(&file, "0.18.2", now + DAY, || Some(apk("v0.19.0")));
    let kept = check(&file, "0.18.2", now + 2 * DAY, || None);
    assert_eq!(kept.expect("kept").version, "0.19.0");
}

#[test]
fn a_clock_put_back_doesnt_stop_it_asking() {
    let folder = Folder::new();
    let file = folder.file();
    check(&file, "0.18.2", 100 * DAY, || None);
    let found = check(&file, "0.18.2", 50 * DAY, || Some(apk("v0.19.0")));
    assert!(found.is_some());
}

/// `cargo test newer_live -- --ignored`: GitHub's real answer still reads as one.
#[test]
#[ignore = "asks GitHub"]
fn newer_live() {
    let release: Release = serde_json::from_str(&ask().expect("an answer")).expect("a release");
    assert!(Version::parse(release.tag_name.trim_start_matches('v')).is_ok());
    assert!(release.html_url.starts_with(RELEASES));
    assert!(!release.assets.is_empty());
}
