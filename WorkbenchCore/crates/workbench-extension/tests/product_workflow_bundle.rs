use workbench_extension::skill_service::builtin_skills_corpus;

#[test]
fn product_workflow_and_state_helper_ship_together() {
    let corpus = builtin_skills_corpus();
    for path in [
        "product-lifecycle/SKILL.md",
        "product-lifecycle/scripts/project_state.py",
        "product-research/SKILL.md",
        "product-research/scripts/research_state.py",
    ] {
        let file = corpus.get_file(path).expect("product workflow asset must be embedded");
        assert!(!file.contents().is_empty());
    }
}

#[test]
fn unknown_product_workflow_is_not_resolved() {
    assert!(builtin_skills_corpus().get_file("unknown-product/SKILL.md").is_none());
}
