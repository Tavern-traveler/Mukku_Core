
'use strict';

const Application = require('./core/application');
const CommandLine = require('./core/command-line');
const securityLogger = require('./security/security-logger');
const PermissionManager = require('./security/permission-manager');
const loadPermissionConfig = require('./security/permission-config');
const CommandRegistry = require('./commands/command-registry');
const registerCoreCommands = require('./commands/core-commands');
const ActionRegistry = require('./actions/action-registry');
const registerCoreActions = require('./actions/core-actions');
const MemoryStore = require('./memory/memory-store');
const KnowledgeEngine = require('./knowledge/knowledge-engine');
const KnowledgeContextBuilder = require('./knowledge/knowledge-context-builder');

const logger = require('./core/logger');

// Ошибка журналирования не должна нарушать работу приложения.
async function safeLog(level, message, details = null) {
    try {
        await logger[level](message, details);
    } catch {
        // Ошибка записи не должна прерывать работу приложения.
    }
}

// Создаём ядро.
const app = new Application();

// Загружаем конфигурацию разрешений.
const initialPermissions = loadPermissionConfig();

securityLogger.writeSecurityLog('permissions.config_loaded', {
    count: initialPermissions.length
});

// Создаём менеджер разрешений.
const permissions = new PermissionManager(
    initialPermissions,
    securityLogger.writeSecurityLog
);

// Создаём хранилище памяти.
const memory = new MemoryStore({
    filePath: require('node:path').join(
        __dirname,
        '..',
        'memory',
        'store.json'
    )
});

// Создаём движок анализа знаний.
const knowledge = new KnowledgeEngine({
    memory
});

// Создаём построитель контекста знаний.
const knowledgeContextBuilder = new KnowledgeContextBuilder();

// Создаём реестр системных действий.
const actionRegistry = new ActionRegistry(
    permissions,
    {
        application: app,
        memory,
        knowledge,
        knowledgeContextBuilder
    }
);

// Регистрируем базовые действия.
registerCoreActions(actionRegistry);

// Создаём диспетчер команд.
const registry = new CommandRegistry(permissions);

registerCoreCommands(
    registry,
    permissions,
    actionRegistry
);

// Создаём интерфейс.
const commandLine = new CommandLine(app, registry);

async function main() {
    try {
        // Проверяем и загружаем память до запуска ядра.
        await memory.initialize();

        await safeLog(
            'info',
            'Хранилище памяти успешно инициализировано.'
        );

        await safeLog(
            'info',
            `Зарегистрировано системных действий: ${actionRegistry.getAll().length}`
        );

        await app.start();
        await commandLine.start();
    } catch (error) {
        await safeLog(
            'error',
            'Критическая ошибка приложения.',
            error.stack
        );

        process.exitCode = 1;
    } finally {
        try {
            await app.stop();
        } catch (error) {
            await safeLog(
                'error',
                'Ошибка при остановке ядра.',
                error.stack
            );

            process.exitCode = 1;
        }

        try {
            await logger.flush();
        } catch {
            process.exitCode = 1;
        }
    }
}

main();





