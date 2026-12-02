//! The desktop app: Keel's desktop shell and sync (crate `keel`) with Cartula's names.

/// Cartula's names for Keel: literal, as on users' devices and on the wire once released (never
/// change them: a typo loses a portable copy's data, or the discovery by and pairing with PCs on
/// older builds)
pub const KEEL: keel::Config = keel::Config {
    desktop: keel::desktop::Config { portable_dir: "Cartula-data" },
    sync: keel::sync::Config {
        default_port: 47780,
        code_prefix: "CA1",
        channel_label: "cartula",
        service_type: "_cartula._tcp.local.",
        mdns_host_prefix: "cartula-",
        tls_name: "cartula",
        pair_hash_prefix: "cartula-pair-v2",
        thread_name: "cartula-sync",
    },
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // (Keel's builder registers the single instance, the dialog plugin, sync's state, the commands
    // and the window: don't add them again, and don't start from a builder of our own)
    keel::desktop::builder(&KEEL).run(tauri::generate_context!()).expect("error while running the Cartula desktop app");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keel_config_is_unchanged() {
        assert_eq!(KEEL, keel::known::CARTULA);
    }
}
