use workbench_assistant::builtin::BuiltinAssistantRegistry;

#[test]
fn product_presets_are_enabled_with_resolvable_workflow_rules() {
    let registry = BuiltinAssistantRegistry::load_embedded();
    for id in ["product-analyst", "product-manager", "product-developer"] {
        let assistant = registry.get(id).expect("product preset is shipped");
        assert!(assistant.default_enabled);
        assert_eq!(assistant.agent_ref, "aionrs");
        assert!(assistant.enabled_skills.iter().any(|s| s == "product-lifecycle"));
        for locale in ["en-US", "zh-CN"] {
            let rule = registry.rule_bytes(id, locale).expect("localized rules resolve");
            assert!(!rule.is_empty());
        }
    }
}

#[test]
fn unknown_product_preset_cannot_resolve_rules() {
    let registry = BuiltinAssistantRegistry::load_embedded();
    assert!(registry.rule_bytes("unregistered-product", "zh-CN").is_none());
}

#[test]
fn research_skill_available_to_research_only() {
    let registry = BuiltinAssistantRegistry::load_embedded();
    assert!(
        registry
            .get("product-analyst")
            .unwrap()
            .enabled_skills
            .iter()
            .any(|s| s == "product-research")
    );
    assert!(
        !registry
            .get("product-manager")
            .unwrap()
            .enabled_skills
            .iter()
            .any(|s| s == "product-research")
    );
}
