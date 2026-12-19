
'use strict';

function formatActionResult(execution) {
    if (!execution.success) {
        return `Ошибка действия (${execution.code}): ${execution.message}`;
    }

    if (
        execution.result === null ||
        execution.result === undefined
    ) {
        return 'Операция выполнена. Запись не найдена или результат отсутствует.';
    }

    if (
        Array.isArray(execution.result) &&
        execution.result.length === 0
    ) {
        return 'Записей не найдено.';
    }

    return JSON.stringify(execution.result, null, 2);
}

function parseJsonArguments(rawArguments) {
    const source = rawArguments.trim();

    if (!source) {
        return {};
    }

    let parsed;

    try {
        parsed = JSON.parse(source);
    } catch {
        throw new Error(
            'Некорректный JSON. Проверьте кавычки, запятые и скобки.'
        );
    }

    if (
        parsed === null ||
        typeof parsed !== 'object' ||
        Array.isArray(parsed)
    ) {
        throw new Error(
            'Аргументы должны быть JSON-объектом.'
        );
    }

    return parsed;
}

function registerCoreCommands(registry, permissions, actionRegistry) {
    registry.register(
        'помощь',
        'Показывает список доступных команд.',
        ({ registry }) => {
            const commands = registry.getAll();

            return [
                'Доступные команды:',
                ...commands.map(command =>
                    `  ${command.name} — ${command.description}`
                )
            ].join('\n');
        }
    );

    registry.register(
        'статус',
        'Показывает состояние ядра.',
        ({ application }) => {
            const status = application.getStatus();

            return [
                `Состояние ядра: ${status.state}`,
                `Время работы: ${status.uptimeSeconds} сек.`
            ].join('\n');
        }
    );

    registry.register(
        'system.status',
        'Получает состояние ядра через реестр действий.',
        async () => {
            const execution = await actionRegistry.execute(
                'system.status',
                {},
                { actor: 'user' }
            );

            if (!execution.success) {
                return `Ошибка действия: ${execution.message}`;
            }

            return [
                'Результат системного действия:',
                JSON.stringify(execution.result, null, 2)
            ].join('\n');
        }
    );

    
    registry.register(
        'выполнить',
        'Запускает зарегистрированное системное действие.',
        async ({ arguments: actionArguments }) => {
            if (
                typeof actionArguments !== 'string' ||
                !actionArguments.trim()
            ) {
                return 'Не указано название действия.';
            }

            const normalizedArguments = actionArguments.trim();
            const separatorIndex = normalizedArguments.search(/\s/);

            const actionName = separatorIndex === -1
                ? normalizedArguments
                : normalizedArguments.slice(0, separatorIndex);

            const jsonArguments = separatorIndex === -1
                ? ''
                : normalizedArguments.slice(separatorIndex).trim();

            let input = {};

            if (jsonArguments) {
                try {
                    input = JSON.parse(jsonArguments);
                } catch {
                    return 'Некорректный JSON аргументов действия.';
                }

                if (
                    input === null ||
                    typeof input !== 'object' ||
                    Array.isArray(input)
                ) {
                    return 'Аргументы действия должны быть JSON-объектом.';
                }
            }

            const execution = await actionRegistry.execute(
                actionName,
                input,
                { actor: 'user' }
            );

            if (!execution.success) {
                return `Ошибка действия (${execution.code}): ${execution.message}`;
            }

            return [
                `Действие "${actionName}" выполнено.`,
                JSON.stringify(execution.result, null, 2)
            ].join('\n');
        }
    );


    registry.register(
        'память',
        'Управляет записями долговременной памяти.',
        async ({ arguments: rawArguments = '' }) => {
            if (typeof rawArguments !== 'string') {
                return 'Аргументы команды должны быть строкой.';
            }

            const trimmed = rawArguments.trim();

            if (!trimmed) {
                return [
                    'Команды памяти:',
                    '',
                    'Чтение:',
                    '  память список [JSON]',
                    '  память поиск {"query":"текст"}',
                    '  память получить {"id":"ID"}',
                    '  память история {"id":"ID","limit":20}',
                    '  память дубликаты',
                    '  память связи {"id":"ID"}',
                    '',
                    'Изменение:',
                    '  память добавить {"type":"fact","content":"текст","source":"источник записи","eventSource":"CLI","reason":"причина добавления"}',
                    '  память изменить {"id":"ID","content":"новый текст","eventSource":"CLI","reason":"причина изменения"}',
                    '  память подтвердить {"id":"ID","eventSource":"CLI","reason":"основание подтверждения"}',
                    '  память отклонить {"id":"ID","eventSource":"CLI","reason":"основание отклонения"}',
                    '  память удалить {"id":"ID","eventSource":"CLI","reason":"причина удаления"}',
                    '',
                    'Связи:',
                    '  память связать {"fromId":"ID","toId":"ID","type":"related","source":"источник"}',
                    '  память отвязать {"relationId":"ID"}',
                    '',
                    'Варианты типа связи: related, supports, contradicts.',
                    'Варианты типа записи: fact, preference, project, rule, note.'
                ].join('\n');
            }

            const separator = trimmed.search(/\s/);

            const operation = separator === -1
                ? trimmed.toLowerCase()
                : trimmed.slice(0, separator).toLowerCase();

            const jsonArguments = separator === -1
                ? ''
                : trimmed.slice(separator).trim();

            const actionNames = {
                список: 'memory.list',
                поиск: 'memory.search',
                добавить: 'memory.add',
                получить: 'memory.get',
                история: 'memory.history',
                изменить: 'memory.update',
                подтвердить: 'memory.confirm',
                отклонить: 'memory.reject',
                удалить: 'memory.delete',
                дубликаты: 'memory.duplicates',
                связать: 'memory.link',
                связи: 'memory.relations',
                отвязать: 'memory.unlink'
            };

            const actionName = actionNames[operation];

            if (!actionName) {
                return `Неизвестная операция памяти: "${operation}". Используйте "память" для справки.`;
            }

            let input;

            try {
                input = parseJsonArguments(jsonArguments);
            } catch (error) {
                return error.message;
            }

            const execution = await actionRegistry.execute(
                actionName,
                input,
                { actor: 'user' }
            );

            return formatActionResult(execution);
        }
    );

    registry.register(
        'действия',
        'Показывает список зарегистрированных системных действий.',
        () => {
            const actions = actionRegistry.getAll();

            if (actions.length === 0) {
                return 'Системные действия пока не зарегистрированы.';
            }

            return [
                'Зарегистрированные системные действия:',
                ...actions.map(action => {
                    const permission = action.permission
                        ? ` [разрешение: ${action.permission}]`
                        : ' [без дополнительного разрешения]';

                    return `  ${action.name} — ${action.description}${permission}`;
                })
            ].join('\n');
        }
    );

    registry.register(
        'разрешения',
        'Показывает выданные разрешения.',
        () => {
            const granted = permissions.getAll();

            if (granted.length === 0) {
                return 'У Микки пока нет дополнительных разрешений.';
            }

            return [
                'Выданные разрешения:',
                ...granted.map(permission => `  - ${permission}`)
            ].join('\n');
        }
    );

    registry.register(
        'выход',
        'Завершает работу приложения.',
        ({ close }) => {
            close();
            return 'Завершение работы Микки...';
        }
    );
}

module.exports = registerCoreCommands;








