# 本分支修改记录

历史修改清单记录日期：2026-09-18。

本清单通过仓库当前源码与本机上游检出基线逐文件比对生成。“新增”指相对基线新增，不表示文件中的所有内容均独立原创。此历史清单不代表当前版本的完整变更范围。

此处保留早期功能改造的文件清单，当前使用方式以开发说明为准。

## WorkbenchUi


比较基线：`6744099b279b991c17e31c243f0920477bd31cb6`。共 92 个新增或修改文件。

| 状态 | 文件 |
| --- | --- |
| 修改 | [.gitignore](../WorkbenchUi/.gitignore) |
| 新增 | [docs/guides/model-bench.zh-CN.md](../WorkbenchUi/docs/guides/model-bench.zh-CN.md) |
| 修改 | [mobile/assets/images/icon.png](../WorkbenchUi/mobile/assets/images/icon.png) |
| 修改 | [package.json](../WorkbenchUi/package.json) |
| 修改 | [packages/desktop/electron-builder.yml](../WorkbenchUi/packages/desktop/electron-builder.yml) |
| 新增 | [packages/desktop/src/common/branding.ts](../WorkbenchUi/packages/desktop/src/common/branding.ts) |
| 修改 | [packages/desktop/src/common/config/i18n-config.json](../WorkbenchUi/packages/desktop/src/common/config/i18n-config.json) |
| 修改 | [packages/desktop/src/index.ts](../WorkbenchUi/packages/desktop/src/index.ts) |
| 修改 | [packages/desktop/src/process/resources/builtinMcp/cdpBridge.ts](../WorkbenchUi/packages/desktop/src/process/resources/builtinMcp/cdpBridge.ts) |
| 修改 | [packages/desktop/src/process/resources/builtinMcp/cdpTargetProtocol.ts](../WorkbenchUi/packages/desktop/src/process/resources/builtinMcp/cdpTargetProtocol.ts) |
| 修改 | [packages/desktop/src/process/services/i18n/index.ts](../WorkbenchUi/packages/desktop/src/process/services/i18n/index.ts) |
| 修改 | [packages/desktop/src/process/utils/appMenu.ts](../WorkbenchUi/packages/desktop/src/process/utils/appMenu.ts) |
| 修改 | [packages/desktop/src/process/utils/runBackendMigrations.ts](../WorkbenchUi/packages/desktop/src/process/utils/runBackendMigrations.ts) |
| 修改 | [packages/desktop/src/process/utils/tray.ts](../WorkbenchUi/packages/desktop/src/process/utils/tray.ts) |
| 修改 | [packages/desktop/src/renderer/assets/logos/brand/app.png](../WorkbenchUi/packages/desktop/src/renderer/assets/logos/brand/app.png) |
| 修改 | [packages/desktop/src/renderer/components/agent/ChannelConflictWarning.tsx](../WorkbenchUi/packages/desktop/src/renderer/components/agent/ChannelConflictWarning.tsx) |
| 修改 | [packages/desktop/src/renderer/components/base/ButlerDiagnoseButton.tsx](../WorkbenchUi/packages/desktop/src/renderer/components/base/ButlerDiagnoseButton.tsx) |
| 修改 | [packages/desktop/src/renderer/components/chat/MobileActionSheet/useAttachEntry.tsx](../WorkbenchUi/packages/desktop/src/renderer/components/chat/MobileActionSheet/useAttachEntry.tsx) |
| 修改 | [packages/desktop/src/renderer/components/layout/DocumentTitle.tsx](../WorkbenchUi/packages/desktop/src/renderer/components/layout/DocumentTitle.tsx) |
| 修改 | [packages/desktop/src/renderer/components/layout/Layout.tsx](../WorkbenchUi/packages/desktop/src/renderer/components/layout/Layout.tsx) |
| 修改 | [packages/desktop/src/renderer/components/layout/Router.tsx](../WorkbenchUi/packages/desktop/src/renderer/components/layout/Router.tsx) |
| 修改 | [packages/desktop/src/renderer/components/layout/Sider/index.tsx](../WorkbenchUi/packages/desktop/src/renderer/components/layout/Sider/index.tsx) |
| 修改 | [packages/desktop/src/renderer/components/layout/Titlebar/index.tsx](../WorkbenchUi/packages/desktop/src/renderer/components/layout/Titlebar/index.tsx) |
| 修改 | [packages/desktop/src/renderer/components/media/FileAttachButton.tsx](../WorkbenchUi/packages/desktop/src/renderer/components/media/FileAttachButton.tsx) |
| 修改 | [packages/desktop/src/renderer/components/settings/SettingsModal/contents/AboutModalContent.tsx](../WorkbenchUi/packages/desktop/src/renderer/components/settings/SettingsModal/contents/AboutModalContent.tsx) |
| 修改 | [packages/desktop/src/renderer/components/settings/SettingsModal/contents/FeedbackReportModal.tsx](../WorkbenchUi/packages/desktop/src/renderer/components/settings/SettingsModal/contents/FeedbackReportModal.tsx) |
| 修改 | [packages/desktop/src/renderer/components/settings/SettingsModal/contents/WebuiModalContent.tsx](../WorkbenchUi/packages/desktop/src/renderer/components/settings/SettingsModal/contents/WebuiModalContent.tsx) |
| 修改 | [packages/desktop/src/renderer/components/settings/SettingsModal/contents/channels/ChannelModalContent.tsx](../WorkbenchUi/packages/desktop/src/renderer/components/settings/SettingsModal/contents/channels/ChannelModalContent.tsx) |
| 修改 | [packages/desktop/src/renderer/hooks/assistant/useTalkToButler.ts](../WorkbenchUi/packages/desktop/src/renderer/hooks/assistant/useTalkToButler.ts) |
| 新增 | [packages/desktop/src/renderer/hooks/file/useAttachProjectFolders.ts](../WorkbenchUi/packages/desktop/src/renderer/hooks/file/useAttachProjectFolders.ts) |
| 修改 | [packages/desktop/src/renderer/hooks/file/useOpenFileSelector.ts](../WorkbenchUi/packages/desktop/src/renderer/hooks/file/useOpenFileSelector.ts) |
| 修改 | [packages/desktop/src/renderer/hooks/system/notification/useBrowserNotification.ts](../WorkbenchUi/packages/desktop/src/renderer/hooks/system/notification/useBrowserNotification.ts) |
| 修改 | [packages/desktop/src/renderer/hooks/system/notification/useDesktopTurnNotification.ts](../WorkbenchUi/packages/desktop/src/renderer/hooks/system/notification/useDesktopTurnNotification.ts) |
| 修改 | [packages/desktop/src/renderer/index.html](../WorkbenchUi/packages/desktop/src/renderer/index.html) |
| 新增 | [packages/desktop/src/renderer/pages/ModelBench/ModelBench.module.css](../WorkbenchUi/packages/desktop/src/renderer/pages/ModelBench/ModelBench.module.css) |
| 新增 | [packages/desktop/src/renderer/pages/ModelBench/client.ts](../WorkbenchUi/packages/desktop/src/renderer/pages/ModelBench/client.ts) |
| 新增 | [packages/desktop/src/renderer/pages/ModelBench/index.tsx](../WorkbenchUi/packages/desktop/src/renderer/pages/ModelBench/index.tsx) |
| 新增 | [packages/desktop/src/renderer/pages/ModelBench/stream.ts](../WorkbenchUi/packages/desktop/src/renderer/pages/ModelBench/stream.ts) |
| 新增 | [packages/desktop/src/renderer/pages/ModelBench/types.ts](../WorkbenchUi/packages/desktop/src/renderer/pages/ModelBench/types.ts) |
| 修改 | [packages/desktop/src/renderer/pages/TestShowcase.tsx](../WorkbenchUi/packages/desktop/src/renderer/pages/TestShowcase.tsx) |
| 修改 | [packages/desktop/src/renderer/pages/conversation/platforms/acp/AcpSendBox.tsx](../WorkbenchUi/packages/desktop/src/renderer/pages/conversation/platforms/acp/AcpSendBox.tsx) |
| 修改 | [packages/desktop/src/renderer/pages/conversation/platforms/aionrs/AionrsSendBox.tsx](../WorkbenchUi/packages/desktop/src/renderer/pages/conversation/platforms/aionrs/AionrsSendBox.tsx) |
| 修改 | [packages/desktop/src/renderer/pages/guid/components/AssistantSelectionArea.tsx](../WorkbenchUi/packages/desktop/src/renderer/pages/guid/components/AssistantSelectionArea.tsx) |
| 修改 | [packages/desktop/src/renderer/services/feedback/resolveFeedbackModule.ts](../WorkbenchUi/packages/desktop/src/renderer/services/feedback/resolveFeedbackModule.ts) |
| 修改 | [packages/desktop/src/renderer/services/i18n/i18n-keys.d.ts](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/i18n-keys.d.ts) |
| 修改 | [packages/desktop/src/renderer/services/i18n/index.ts](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/index.ts) |
| 修改 | [packages/desktop/src/renderer/services/i18n/locales/de-DE/common.json](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/locales/de-DE/common.json) |
| 修改 | [packages/desktop/src/renderer/services/i18n/locales/en-US/common.json](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/locales/en-US/common.json) |
| 修改 | [packages/desktop/src/renderer/services/i18n/locales/es-ES/common.json](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/locales/es-ES/common.json) |
| 修改 | [packages/desktop/src/renderer/services/i18n/locales/fa-IR/common.json](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/locales/fa-IR/common.json) |
| 修改 | [packages/desktop/src/renderer/services/i18n/locales/fr-FR/common.json](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/locales/fr-FR/common.json) |
| 修改 | [packages/desktop/src/renderer/services/i18n/locales/ja-JP/common.json](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/locales/ja-JP/common.json) |
| 修改 | [packages/desktop/src/renderer/services/i18n/locales/ko-KR/common.json](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/locales/ko-KR/common.json) |
| 修改 | [packages/desktop/src/renderer/services/i18n/locales/pt-BR/common.json](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/locales/pt-BR/common.json) |
| 修改 | [packages/desktop/src/renderer/services/i18n/locales/ru-RU/common.json](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/locales/ru-RU/common.json) |
| 修改 | [packages/desktop/src/renderer/services/i18n/locales/tr-TR/common.json](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/locales/tr-TR/common.json) |
| 修改 | [packages/desktop/src/renderer/services/i18n/locales/uk-UA/common.json](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/locales/uk-UA/common.json) |
| 修改 | [packages/desktop/src/renderer/services/i18n/locales/zh-CN/common.json](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/locales/zh-CN/common.json) |
| 修改 | [packages/desktop/src/renderer/services/i18n/locales/zh-TW/common.json](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/locales/zh-TW/common.json) |
| 新增 | [packages/desktop/src/renderer/services/i18n/startupLanguage.ts](../WorkbenchUi/packages/desktop/src/renderer/services/i18n/startupLanguage.ts) |
| 修改 | [packages/desktop/src/renderer/utils/file/fileSelection.ts](../WorkbenchUi/packages/desktop/src/renderer/utils/file/fileSelection.ts) |
| 修改 | [packages/shared-scripts/src/prepare-workbenchcore.js](../WorkbenchUi/packages/shared-scripts/src/prepare-workbenchcore.js) |
| 修改 | [public/manifest.webmanifest](../WorkbenchUi/public/manifest.webmanifest) |
| 修改 | [public/pwa/icon-180.png](../WorkbenchUi/public/pwa/icon-180.png) |
| 修改 | [public/pwa/icon-192.png](../WorkbenchUi/public/pwa/icon-192.png) |
| 修改 | [public/pwa/icon-512.png](../WorkbenchUi/public/pwa/icon-512.png) |
| 修改 | [resources/app.icns](../WorkbenchUi/resources/app.icns) |
| 修改 | [resources/app.ico](../WorkbenchUi/resources/app.ico) |
| 修改 | [resources/app.png](../WorkbenchUi/resources/app.png) |
| 修改 | [resources/app_dev.png](../WorkbenchUi/resources/app_dev.png) |
| 修改 | [resources/icon.png](../WorkbenchUi/resources/icon.png) |
| 修改 | [tests/unit/assets/prepareWorkbenchCoreLocalBundle.test.ts](../WorkbenchUi/tests/unit/assets/prepareWorkbenchCoreLocalBundle.test.ts) |
| 新增 | [tests/unit/common/branding.test.ts](../WorkbenchUi/tests/unit/common/branding.test.ts) |
| 修改 | [tests/unit/common/i18n.test.ts](../WorkbenchUi/tests/unit/common/i18n.test.ts) |
| 修改 | [tests/unit/cron/cronUtils.test.ts](../WorkbenchUi/tests/unit/cron/cronUtils.test.ts) |
| 修改 | [tests/unit/cron/useCronJobs.dom.test.ts](../WorkbenchUi/tests/unit/cron/useCronJobs.dom.test.ts) |
| 修改 | [tests/unit/feedback/resolveFeedbackModule.test.ts](../WorkbenchUi/tests/unit/feedback/resolveFeedbackModule.test.ts) |
| 修改 | [tests/unit/releasePackagingConfig.test.ts](../WorkbenchUi/tests/unit/releasePackagingConfig.test.ts) |
| 修改 | [tests/unit/renderer/conversation/sendBoxFolderChip.dom.test.tsx](../WorkbenchUi/tests/unit/renderer/conversation/sendBoxFolderChip.dom.test.tsx) |
| 修改 | [tests/unit/renderer/documentTitle.dom.test.tsx](../WorkbenchUi/tests/unit/renderer/documentTitle.dom.test.tsx) |
| 修改 | [tests/unit/renderer/i18nFormat.test.ts](../WorkbenchUi/tests/unit/renderer/i18nFormat.test.ts) |
| 新增 | [tests/unit/renderer/i18nStartup.test.ts](../WorkbenchUi/tests/unit/renderer/i18nStartup.test.ts) |
| 修改 | [tests/unit/renderer/layout/LayoutSiderBrandHome.dom.test.tsx](../WorkbenchUi/tests/unit/renderer/layout/LayoutSiderBrandHome.dom.test.tsx) |
| 新增 | [tests/unit/renderer/modelBench/comparison.test.ts](../WorkbenchUi/tests/unit/renderer/modelBench/comparison.test.ts) |
| 新增 | [tests/unit/renderer/modelBench/page.dom.test.tsx](../WorkbenchUi/tests/unit/renderer/modelBench/page.dom.test.tsx) |
| 新增 | [tests/unit/renderer/modelBench/stream.test.ts](../WorkbenchUi/tests/unit/renderer/modelBench/stream.test.ts) |
| 修改 | [tests/unit/renderer/updateMigrationInterception.dom.test.tsx](../WorkbenchUi/tests/unit/renderer/updateMigrationInterception.dom.test.tsx) |
| 修改 | [tests/unit/renderer/useBrowserNotification.dom.test.tsx](../WorkbenchUi/tests/unit/renderer/useBrowserNotification.dom.test.tsx) |
| 修改 | [tests/unit/renderer/useDesktopTurnNotification.dom.test.tsx](../WorkbenchUi/tests/unit/renderer/useDesktopTurnNotification.dom.test.tsx) |
| 修改 | [tests/unit/renderer/utils/fileSelection.test.ts](../WorkbenchUi/tests/unit/renderer/utils/fileSelection.test.ts) |
| 修改 | [tests/unit/settings/AboutModalContent.dom.test.tsx](../WorkbenchUi/tests/unit/settings/AboutModalContent.dom.test.tsx) |
| 修改 | [tests/unit/settings/AssistantSelectionArea.dom.test.tsx](../WorkbenchUi/tests/unit/settings/AssistantSelectionArea.dom.test.tsx) |

## WorkbenchCore


比较基线：`f11be9166fd235944ed8214fc18ee1ff254fa324`。共 20 个新增或修改文件。

| 状态 | 文件 |
| --- | --- |
| 修改 | [Cargo.lock](../WorkbenchCore/Cargo.lock) |
| 修改 | [crates/workbench-api-types/src/lib.rs](../WorkbenchCore/crates/workbench-api-types/src/lib.rs) |
| 修改 | [crates/workbench-api-types/src/provider.rs](../WorkbenchCore/crates/workbench-api-types/src/provider.rs) |
| 修改 | [crates/workbench-app/tests/agent_provider_health_e2e.rs](../WorkbenchCore/crates/workbench-app/tests/agent_provider_health_e2e.rs) |
| 修改 | [crates/workbench-system/Cargo.toml](../WorkbenchCore/crates/workbench-system/Cargo.toml) |
| 修改 | [crates/workbench-system/src/provider.rs](../WorkbenchCore/crates/workbench-system/src/provider.rs) |
| 新增 | [crates/workbench-system/src/provider/benchmark.rs](../WorkbenchCore/crates/workbench-system/src/provider/benchmark.rs) |
| 新增 | [crates/workbench-system/src/provider/benchmark_tests.rs](../WorkbenchCore/crates/workbench-system/src/provider/benchmark_tests.rs) |
| 修改 | [crates/workbench-system/src/routes.rs](../WorkbenchCore/crates/workbench-system/src/routes.rs) |
| 修改 | [crates/workbench-system/tests/provider_routes.rs](../WorkbenchCore/crates/workbench-system/tests/provider_routes.rs) |
| 修改 | [scripts/just/aionrs-changelog-footer.ps1](../WorkbenchCore/scripts/just/aionrs-changelog-footer.ps1) |
| 修改 | [scripts/just/aionrs-changelog-footer.test.ps1](../WorkbenchCore/scripts/just/aionrs-changelog-footer.test.ps1) |
| 修改 | [scripts/just/auto-commit-fixes.ps1](../WorkbenchCore/scripts/just/auto-commit-fixes.ps1) |
| 修改 | [scripts/just/build.ps1](../WorkbenchCore/scripts/just/build.ps1) |
| 修改 | [scripts/just/cargo.ps1](../WorkbenchCore/scripts/just/cargo.ps1) |
| 修改 | [scripts/just/cat-config.ps1](../WorkbenchCore/scripts/just/cat-config.ps1) |
| 修改 | [scripts/just/install.ps1](../WorkbenchCore/scripts/just/install.ps1) |
| 修改 | [scripts/just/update-aionrs.ps1](../WorkbenchCore/scripts/just/update-aionrs.ps1) |
| 修改 | [scripts/migration/check-immutability.ps1](../WorkbenchCore/scripts/migration/check-immutability.ps1) |
| 修改 | [scripts/migration/check-immutability.test.ps1](../WorkbenchCore/scripts/migration/check-immutability.test.ps1) |
