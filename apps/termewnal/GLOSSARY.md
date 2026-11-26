# Termewnal Landing

Product landing and installer distribution hub for the Termewnal pure-Rust desktop terminal emulator (`apps/termewnal/`), hosted on GitHub Pages and linked to GitHub Releases.

## Language

**Release Channel**:
The stable distribution target (`v1.0.0`) publishing verified desktop artifacts for Linux and Windows on GitHub Releases.
_Avoid_: Download bucket, build feed, nightly drop

**Installer Package**:
An OS-native installation artifact (`termewnal_1.0.0_amd64.deb` for Linux, `termewnal-1.0.0-windows-x86_64-setup.exe` for Windows) or portable archive (`.tar.gz`, `.zip`) built from a tagged release.
_Avoid_: Binary blob, setup zip, raw executable

**Checksum Manifest**:
The `SHA256SUMS.txt` cryptographic digest file published alongside each release so users can verify downloaded installers locally.
_Avoid_: Hash list, verification string

**Workspace Terms (Inherited from `termewnal`)**:
All feature descriptions preserve the canonical nouns from the Termewnal repository (`Profile`, `Session`, `Tunnel`, `Transfer`, `Transport`, `Vault`, `Quick Command`, `Workspace Template`, `Login Script`, `Highlight Rule`) instead of `Tab`, `Bookmark`, `Keystore`, or `Forward rule`.
