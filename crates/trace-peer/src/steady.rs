//! A stream that isn't put off by an interruption. When a phone or laptop sleeps, the
//! system wakes whatever is waiting on the network with "interrupted" (Linux does this
//! to any socket with a timeout). Nothing is wrong with the connection, but `WebSocket`
//! would report it as an error, and the line would drop at every sleep.

use std::io::{ErrorKind, Read, Result, Write};

pub struct Steady<S>(pub S);

fn retry<T>(mut action: impl FnMut() -> Result<T>) -> Result<T> {
    loop {
        match action() {
            Err(e) if e.kind() == ErrorKind::Interrupted => {}
            done => return done,
        }
    }
}

impl<S: Read> Read for Steady<S> {
    fn read(&mut self, buf: &mut [u8]) -> Result<usize> {
        retry(|| self.0.read(buf))
    }
}

impl<S: Write> Write for Steady<S> {
    fn write(&mut self, buf: &[u8]) -> Result<usize> {
        retry(|| self.0.write(buf))
    }

    fn flush(&mut self) -> Result<()> {
        retry(|| self.0.flush())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Interrupted twice, then does what it was asked; then times out.
    struct Slept(u32);

    impl Slept {
        fn next(&mut self) -> Result<usize> {
            self.0 += 1;
            match self.0 {
                1 | 2 => Err(ErrorKind::Interrupted.into()),
                3 => Ok(1),
                _ => Err(ErrorKind::WouldBlock.into()),
            }
        }
    }

    impl Read for Slept {
        fn read(&mut self, _: &mut [u8]) -> Result<usize> {
            self.next()
        }
    }

    impl Write for Slept {
        fn write(&mut self, _: &[u8]) -> Result<usize> {
            self.next()
        }
        fn flush(&mut self) -> Result<()> {
            self.next().map(|_| ())
        }
    }

    #[test]
    fn a_sleep_doesnt_end_a_read_or_a_write() {
        assert_eq!(Steady(Slept(0)).read(&mut [0]).ok(), Some(1));
        assert_eq!(Steady(Slept(0)).write(&[0]).ok(), Some(1));
        assert!(Steady(Slept(0)).flush().is_ok());
    }

    #[test]
    fn a_timeout_still_shows() {
        let timed_out = Steady(Slept(3)).read(&mut [0]).unwrap_err();
        assert_eq!(timed_out.kind(), ErrorKind::WouldBlock);
    }
}
