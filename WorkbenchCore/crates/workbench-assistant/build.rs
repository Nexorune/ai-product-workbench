fn main() {
    // New assistant manifests and rules must enter incremental builds as well.
    println!("cargo:rerun-if-changed=../workbench-app/assets/builtin-assistants");
}
