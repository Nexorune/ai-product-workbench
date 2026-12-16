fn main() {
    // The embedded corpus must refresh when assets change or new skills appear.
    println!("cargo:rerun-if-changed=../workbench-app/assets/builtin-skills");
}
