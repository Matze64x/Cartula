//! The desktop app's endpoint for phones without the app around it, for end-to-end tests
//! (`tests/e2e/phone-sync.spec.ts`): Keel's test endpoint with Cartula's names.
//!
//! Usage: sync_endpoint <state folder>

fn main() {
    keel::sync::test_endpoint::run(cartula_lib::KEEL.sync);
}
