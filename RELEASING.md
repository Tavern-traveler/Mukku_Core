# Release Policy / Правила выпусков

This document defines how Mukku Core versions and releases should be prepared.
Этот документ описывает порядок подготовки версий и релизов Mukku Core.

## Versioning / Версионирование

Mukku Core follows Semantic Versioning (SemVer): `MAJOR.MINOR.PATCH`.

While the project is in the `0.x.y` stage, the public API and internal architecture may still change:
Пока проект находится на стадии `0.x.y`, публичный API и внутренняя архитектура могут меняться:

- **PATCH** (`0.1.1`): backward-compatible bug fixes, tests, and documentation corrections.
- **MINOR** (`0.2.0`): new backward-compatible capabilities or modules.
- **MAJOR** (`1.0.0` and later): breaking changes to documented interfaces, configuration, or behavior.

- **PATCH** (`0.1.1`): исправления ошибок без нарушения совместимости, тесты и исправления документации.
- **MINOR** (`0.2.0`): новые возможности и модули без нарушения совместимости.
- **MAJOR** (`1.0.0` и далее): несовместимые изменения документированных интерфейсов, конфигурации или поведения.

## Release requirements / Условия выпуска

A release should be published only when all applicable checks are complete:
Релиз публикуется только после выполнения применимых проверок:

1. The intended changes are merged into `main`.
2. GitHub Actions completes successfully on the exact commit being released.
3. The test suite passes; failures, skipped tests, and known limitations are reviewed.
4. Documentation and configuration examples reflect the released behavior.
5. No secrets, local runtime data, logs, or personal memory files are included.
6. The release notes describe changes, compatibility considerations, and known limitations.

1. Все запланированные изменения включены в `main`.
2. GitHub Actions успешно завершился именно для выпускаемого коммита.
3. Набор тестов пройден; ошибки, пропущенные тесты и известные ограничения проверены.
4. Документация и примеры конфигурации соответствуют выпускаемому поведению.
5. В релиз не попали секреты, локальные данные, журналы или файлы личной памяти.
6. В описании релиза перечислены изменения, вопросы совместимости и известные ограничения.

## Tags and GitHub Releases / Теги и релизы GitHub

- Use annotated Git tags named `vMAJOR.MINOR.PATCH` (for example, `v0.1.0`).
- Create a GitHub Release from the matching tag.
- Do not create a tag or release merely because the package version exists in `package.json`.
- Do not publish a release while the project is still being prepared unless the maintainers explicitly decide to do so.

- Используйте аннотированные Git-теги вида `vMAJOR.MINOR.PATCH` (например, `v0.1.0`).
- Создавайте GitHub Release на основе соответствующего тега.
- Не создавайте тег или релиз только потому, что версия указана в `package.json`.
- Не публикуйте релиз, пока проект находится в стадии подготовки, если сопровождающие явно не приняли такое решение.

## Pre-release status / Статус до первого стабильного релиза

Until `1.0.0`, Mukku Core should be treated as pre-release software. Version `0.1.0` in `package.json` is the current package version, not a declaration that a public GitHub Release has been published.

До выхода `1.0.0` Mukku Core следует считать программным обеспечением на стадии предварительной разработки. Версия `0.1.0` в `package.json` — текущая версия пакета, а не подтверждение публикации GitHub Release.
