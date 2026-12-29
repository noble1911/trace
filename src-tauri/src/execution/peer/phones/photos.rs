//! Photos a phone sent ahead of the message they go with. Each connection has its own,
//! in memory only: few, not for long, and gone when it closes.

use std::time::{Duration, Instant};

use base64::Engine;

/// As many as go with one message.
const MAX_PHOTOS: usize = 6;
/// Base64. The phone shrinks each to well under this; a frame can't be over 1 MB.
const MAX_DATA: usize = 700 * 1024;
const KEEP_FOR: Duration = Duration::from_secs(5 * 60);

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Photo {
    pub bytes: Vec<u8>,
    /// From what the bytes are, never from the phone.
    pub extension: &'static str,
}

impl Photo {
    fn read(data: &str) -> Result<Self, String> {
        if data.len() > MAX_DATA {
            return Err("That photo is too big.".to_string());
        }
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(data)
            .map_err(|_| "A photo must be base64.".to_string())?;
        let extension = image_extension(&bytes).ok_or("That isn't a photo.")?;
        Ok(Photo { bytes, extension })
    }
}

/// The kinds the agents take inline (`agent_session::attachments::image_media_type`),
/// by how their files begin.
fn image_extension(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        Some("jpg")
    } else if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("png")
    } else if bytes.starts_with(b"GIF8") {
        Some("gif")
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        Some("webp")
    } else {
        None
    }
}

struct Held {
    workspace_id: String,
    id: String,
    photo: Photo,
    at: Instant,
}

/// Photos waiting for their message, oldest first.
#[derive(Default)]
pub struct Waiting(Vec<Held>);

impl Waiting {
    /// Keep one. Sent again it replaces itself, and past the limit the oldest goes.
    pub fn add(
        &mut self,
        workspace_id: String,
        id: String,
        data: &str,
        now: Instant,
    ) -> Result<(), String> {
        let photo = Photo::read(data)?;
        self.0
            .retain(|h| h.id != id || h.workspace_id != workspace_id);
        if self.0.len() >= MAX_PHOTOS {
            self.0.remove(0);
        }
        self.0.push(Held {
            workspace_id,
            id,
            photo,
            at: now,
        });
        Ok(())
    }

    /// The photos a message names, in its order. None are kept for that agent after.
    pub fn take(
        &mut self,
        workspace_id: &str,
        ids: &[String],
        now: Instant,
    ) -> Result<Vec<Photo>, String> {
        self.expire(now);
        let found: Option<Vec<Photo>> = ids
            .iter()
            .map(|id| {
                let mut held = self.0.iter();
                held.find(|h| h.id == *id && h.workspace_id == workspace_id)
                    .map(|h| h.photo.clone())
            })
            .collect();
        let found = found.ok_or("The photos didn't all arrive. Send it again.")?;
        if !ids.is_empty() {
            self.0.retain(|h| h.workspace_id != workspace_id);
        }
        Ok(found)
    }

    /// Drop what no message came for.
    pub fn expire(&mut self, now: Instant) {
        self.0.retain(|h| now.duration_since(h.at) < KEEP_FOR);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const JPEG: &str = "/9j/4A==";
    const GIF: &str = "R0lGODlh";

    fn add(w: &mut Waiting, ws: &str, id: &str, data: &str, now: Instant) -> Result<(), String> {
        w.add(ws.into(), id.into(), data, now)
    }

    fn take(w: &mut Waiting, ws: &str, ids: &[&str], now: Instant) -> Result<Vec<Photo>, String> {
        let ids: Vec<String> = ids.iter().map(|i| i.to_string()).collect();
        w.take(ws, &ids, now)
    }

    #[test]
    fn a_photo_is_known_by_its_bytes() {
        assert_eq!(Photo::read(JPEG).unwrap().extension, "jpg");
        assert_eq!(Photo::read(GIF).unwrap().extension, "gif");
        assert_eq!(image_extension(b"RIFF\0\0\0\0WEBPVP8 "), Some("webp"));
        assert_eq!(image_extension(b"RIFF\0\0\0\0WAVE"), None);
        assert_eq!(image_extension(b"\x89PNG\r\n\x1a\n.."), Some("png"));
        for bad in ["", "aGVsbG8=", "not base64!", "PHN2Zz4="] {
            assert!(Photo::read(bad).is_err(), "{bad}");
        }
        assert!(Photo::read(&"A".repeat(MAX_DATA + 1)).is_err());
    }

    #[test]
    fn a_message_takes_its_own_photos_in_order_once() {
        let (mut w, now) = (Waiting::default(), Instant::now());
        add(&mut w, "a", "1", JPEG, now).unwrap();
        add(&mut w, "a", "2", GIF, now).unwrap();
        add(&mut w, "b", "1", GIF, now).unwrap();
        assert!(take(&mut w, "a", &["3"], now).is_err());
        assert_eq!(take(&mut w, "a", &[], now), Ok(Vec::new()));
        let taken = take(&mut w, "a", &["2", "1"], now).unwrap();
        let kinds: Vec<_> = taken.iter().map(|p| p.extension).collect();
        assert_eq!(kinds, ["gif", "jpg"]);
        assert!(take(&mut w, "a", &["1"], now).is_err());
        assert_eq!(take(&mut w, "b", &["1"], now).unwrap().len(), 1);
    }

    #[test]
    fn they_are_few_and_dont_wait_for_ever() {
        let (mut w, now) = (Waiting::default(), Instant::now());
        for n in 0..=MAX_PHOTOS {
            add(&mut w, "a", &n.to_string(), JPEG, now).unwrap();
            add(&mut w, "a", &n.to_string(), JPEG, now).unwrap();
        }
        assert_eq!(w.0.len(), MAX_PHOTOS);
        assert_eq!(w.0[0].id, "1", "the oldest went");
        w.expire(now + KEEP_FOR);
        assert!(w.0.is_empty());
    }
}
