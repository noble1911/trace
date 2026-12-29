//! Opening a peer and saying hello lives in the shared crate; its tests stay here,
//! beside the scripted server they use.

pub use trace_peer::connect::*;

#[cfg(test)]
#[path = "connect_tests.rs"]
mod tests;
