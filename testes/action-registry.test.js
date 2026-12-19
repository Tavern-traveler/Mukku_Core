'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const ActionRegistry = require('../src/actions/action-registry');
const PermissionManager = require('../src/security/permission-manager');

test('Регистрация и выполнение действия', async () => {
    const registry = new ActionRegistry();

    registry.register(
        'test.action',
        'Тестовое действие',
        () => 'Успешно'
    );

    const result = await registry.execute('test.action');

    assert.equal(result.success, true);
    assert.equal(result.result, 'Успешно');
});

test('Неизвестное действие возвращает ошибку', async () => {
    const registry = new ActionRegistry();

    const result = await registry.execute('unknown.action');

    assert.equal(result.success, false);
    assert.equal(result.code, 'ACTION_NOT_FOUND');
});

test('Повторная регистрация действия запрещена', () => {
    const registry = new ActionRegistry();

    registry.register('test.action', 'Тест', () => true);

    assert.throws(
        () => registry.register('test.action', 'Повтор', () => true),
        /уже зарегистрировано/
    );
});


test('Обработчик получает входные данные отдельно от сервисов', async () => {
    const fileService = {
        read: () => 'Содержимое файла'
    };

    const registry = new ActionRegistry(
        null,
        { fileService }
    );

    registry.register(
        'test.context',
        'Проверка разделения контекста',
        ({ input, services }) => ({
            requestedFile: input.file,
            content: services.fileService.read()
        })
    );

    const result = await registry.execute('test.context', {
        file: 'notes.txt'
    });

    assert.equal(result.success, true);
    assert.equal(result.result.requestedFile, 'notes.txt');
    assert.equal(result.result.content, 'Содержимое файла');
});


test('Ошибка обработчика не ломает каталог', async () => {
    const registry = new ActionRegistry();

    registry.register(
        'test.error',
        'Действие с ошибкой',
        () => {
            throw new Error('Тестовая ошибка');
        }
    );

    const result = await registry.execute('test.error');

    assert.equal(result.success, false);
    assert.equal(result.code, 'ACTION_FAILED');
});

test('Действие с разрешением выполняется при наличии доступа', async () => {
    const permissions = new PermissionManager(['file.read']);
    const registry = new ActionRegistry(permissions);

    registry.register(
        'file.read',
        'Чтение файла',
        () => 'Доступ разрешён',
        { permission: 'file.read' }
    );

    const result = await registry.execute('file.read');

    assert.equal(result.success, true);
    assert.equal(result.result, 'Доступ разрешён');
});

test('Запрещённое действие не запускает обработчик', async () => {
    const permissions = new PermissionManager();
    const registry = new ActionRegistry(permissions);

    let executed = false;

    registry.register(
        'file.write',
        'Запись файла',
        () => {
            executed = true;
        },
        { permission: 'file.write' }
    );

    const result = await registry.execute('file.write');

    assert.equal(result.success, false);
    assert.equal(result.code, 'PERMISSION_DENIED');
    assert.equal(executed, false);
});

test('Действие с разрешением не выполняется без менеджера доступа', async () => {
    const registry = new ActionRegistry();

    registry.register(
        'system.read',
        'Чтение системы',
        () => true,
        { permission: 'system.read' }
    );

    const result = await registry.execute('system.read');

    assert.equal(result.success, false);
    assert.equal(result.code, 'PERMISSION_MANAGER_UNAVAILABLE');
});

test('Названия действий нормализуются', async () => {
    const registry = new ActionRegistry();

    registry.register('  TEST.ACTION  ', 'Тест', () => true);

    const result = await registry.execute('test.action');

    assert.equal(result.success, true);
});

test('Некорректная регистрация отклоняется', () => {
    const registry = new ActionRegistry();

    assert.throws(
        () => registry.register('', 'Тест', () => true)
    );

    assert.throws(
        () => registry.register('test.action', 'Тест', 'не функция')
    );

    assert.throws(
        () => registry.register(
            'test.permission',
            'Тест',
            () => true,
            { permission: '   ' }
        )
    );
});

test('Каталог возвращает список действий без обработчиков', () => {
    const registry = new ActionRegistry();

    registry.register(
        'file.read',
        'Чтение файла',
        () => true,
        { permission: 'file.read' }
    );

    const actions = registry.getAll();

    assert.equal(actions.length, 1);
    assert.equal(actions[0].name, 'file.read');
    assert.equal(actions[0].permission, 'file.read');
    assert.equal(actions[0].handler, undefined);
});


test('Входные данные не могут подменить системные сервисы', async () => {
    const trustedService = {
        read: () => 'Доверенный сервис'
    };

    const registry = new ActionRegistry(
        null,
        { fileService: trustedService }
    );

    registry.register(
        'test.protection',
        'Проверка защиты сервисов',
        ({ input, services }) => ({
            inputValue: input.value,
            serviceResult: services.fileService.read()
        })
    );

    const result = await registry.execute('test.protection', {
        value: 'Запрос пользователя',
        services: {
            fileService: {
                read: () => 'Подменённый сервис'
            }
        }
    });

    assert.equal(result.success, true);
    assert.equal(result.result.inputValue, 'Запрос пользователя');
    assert.equal(result.result.serviceResult, 'Доверенный сервис');
});

test('Системные сервисы нельзя переопределить через реестр', async () => {
    const registry = new ActionRegistry(null, {
        original: true
    });

    registry.register(
        'test.immutable',
        'Проверка неизменности сервисов',
        ({ services }) => {
            try {
                services.original = false;
            } catch {
                // В строгом режиме изменение замороженного объекта запрещено.
            }

            return services.original;
        }
    );

    const result = await registry.execute('test.immutable');

    assert.equal(result.success, true);
    assert.equal(result.result, true);
});

test('Менеджер разрешений недоступен через входные данные', async () => {
    const permissions = new PermissionManager();
    const registry = new ActionRegistry(permissions);

    registry.register(
        'test.permission.protection',
        'Проверка изоляции разрешений',
        ({ input, services }) => ({
            inputHasManager: Object.hasOwn(input, 'permissionManager'),
            servicesHaveManager: Object.hasOwn(
                services,
                'permissionManager'
            )
        })
    );

    const result = await registry.execute('test.permission.protection', {
        permissionManager: {
            require: () => true
        }
    });

    assert.equal(result.success, true);
    assert.equal(result.result.inputHasManager, true);
    assert.equal(result.result.servicesHaveManager, false);
});



test('Отсутствующее обязательное поле отклоняется', async () => {
    const registry = new ActionRegistry();

    registry.register(
        'test.required',
        'Проверка обязательного поля',
        () => 'Выполнено',
        {
            inputSchema: {
                type: 'object',
                properties: {
                    path: { type: 'string' }
                },
                required: ['path']
            }
        }
    );

    const result = await registry.execute('test.required', {});

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_INPUT');
});

test('Неправильный тип параметра отклоняется', async () => {
    const registry = new ActionRegistry();

    registry.register(
        'test.type',
        'Проверка типа',
        () => true,
        {
            inputSchema: {
                type: 'object',
                properties: {
                    path: { type: 'string' }
                }
            }
        }
    );

    const result = await registry.execute('test.type', {
        path: 123
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_INPUT');
});

test('Неизвестные параметры отклоняются', async () => {
    const registry = new ActionRegistry();

    registry.register(
        'test.extra',
        'Проверка лишних параметров',
        () => true,
        {
            inputSchema: {
                type: 'object',
                properties: {
                    path: { type: 'string' }
                },
                additionalProperties: false
            }
        }
    );

    const result = await registry.execute('test.extra', {
        path: 'notes.txt',
        admin: true
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_INPUT');
});

test('Ограничение длины строки проверяется', async () => {
    const registry = new ActionRegistry();

    registry.register(
        'test.length',
        'Проверка длины',
        () => true,
        {
            inputSchema: {
                type: 'object',
                properties: {
                    name: {
                        type: 'string',
                        minLength: 2,
                        maxLength: 5
                    }
                }
            }
        }
    );

    const shortResult = await registry.execute('test.length', {
        name: 'A'
    });

    const longResult = await registry.execute('test.length', {
        name: 'TooLong'
    });

    const validResult = await registry.execute('test.length', {
        name: 'Micky'
    });

    assert.equal(shortResult.code, 'INVALID_INPUT');
    assert.equal(longResult.code, 'INVALID_INPUT');
    assert.equal(validResult.success, true);
});

test('Числовые ограничения проверяются', async () => {
    const registry = new ActionRegistry();

    registry.register(
        'test.number',
        'Проверка числа',
        () => true,
        {
            inputSchema: {
                type: 'object',
                properties: {
                    count: {
                        type: 'integer',
                        min: 1,
                        max: 10
                    }
                }
            }
        }
    );

    const lowResult = await registry.execute('test.number', {
        count: 0
    });

    const highResult = await registry.execute('test.number', {
        count: 11
    });

    const validResult = await registry.execute('test.number', {
        count: 5
    });

    const fractionalResult = await registry.execute('test.number', {
        count: 2.5
    });

    assert.equal(lowResult.code, 'INVALID_INPUT');
    assert.equal(highResult.code, 'INVALID_INPUT');
    assert.equal(validResult.success, true);
    assert.equal(fractionalResult.code, 'INVALID_INPUT');
});

test('Список разрешённых значений enum проверяется', async () => {
    const registry = new ActionRegistry();

    registry.register(
        'test.enum',
        'Проверка допустимых значений',
        () => true,
        {
            inputSchema: {
                type: 'object',
                properties: {
                    encoding: {
                        type: 'string',
                        enum: ['utf8', 'ascii']
                    }
                }
            }
        }
    );

    const validResult = await registry.execute('test.enum', {
        encoding: 'utf8'
    });

    const invalidResult = await registry.execute('test.enum', {
        encoding: 'unknown'
    });

    assert.equal(validResult.success, true);
    assert.equal(invalidResult.code, 'INVALID_INPUT');
});

test('Некорректные данные не запускают обработчик', async () => {
    const registry = new ActionRegistry();
    let executed = false;

    registry.register(
        'test.no.execution',
        'Проверка блокировки',
        () => {
            executed = true;
        },
        {
            inputSchema: {
                type: 'object',
                properties: {
                    path: { type: 'string' }
                },
                required: ['path']
            }
        }
    );

    const result = await registry.execute('test.no.execution', {});

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_INPUT');
    assert.equal(executed, false);
});

test('Некорректная схема отклоняется при регистрации', () => {
    const registry = new ActionRegistry();

    assert.throws(
        () => registry.register(
            'test.bad.schema',
            'Некорректная схема',
            () => true,
            {
                inputSchema: {
                    type: 'array'
                }
            }
        ),
        /Схема входных данных/
    );

    assert.throws(
        () => registry.register(
            'test.bad.required',
            'Некорректное обязательное поле',
            () => true,
            {
                inputSchema: {
                    type: 'object',
                    properties: {},
                    required: ['missing']
                }
            }
        ),
        /отсутствует в properties/
    );
});

test('Входные данные должны быть обычным объектом', async () => {
    const registry = new ActionRegistry();

    registry.register(
        'test.object',
        'Проверка объекта',
        () => true
    );

    const result = await registry.execute('test.object', 'не объект');

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_INPUT');
});

test('Изменение исходной схемы не влияет на зарегистрированное действие', async () => {
    const registry = new ActionRegistry();

    const schema = {
        type: 'object',
        properties: {
            name: {
                type: 'string',
                maxLength: 5
            }
        },
        additionalProperties: false
    };

    registry.register(
        'test.immutable.schema',
        'Проверка неизменности схемы',
        () => 'Выполнено',
        { inputSchema: schema }
    );

    // Пытаемся изменить исходную схему после регистрации.
    schema.properties.name.maxLength = 100;
    schema.properties.extra = { type: 'boolean' };
    schema.additionalProperties = true;

    const longName = await registry.execute(
        'test.immutable.schema',
        { name: 'VeryLongName' }
    );

    const extraField = await registry.execute(
        'test.immutable.schema',
        { name: 'Mike', extra: true }
    );

    assert.equal(longName.code, 'INVALID_INPUT');
    assert.equal(extraField.code, 'INVALID_INPUT');
});

test('Внутренний каталог действий недоступен извне', async () => {
    const registry = new ActionRegistry();

    registry.register(
        'test.private.catalog',
        'Проверка приватности каталога',
        () => 'Оригинальный обработчик'
    );

    // Пытаемся подменить публичное свойство.
    registry.actions = new Map();

    const result = await registry.execute(
        'test.private.catalog'
    );

    assert.equal(result.success, true);
    assert.equal(result.result, 'Оригинальный обработчик');
});
