
'use strict';

const { success, failure, ERROR_CODES } = require('../core/result');
const { handleError } = require('../core/error-handler');

const TRUSTED_ACTORS = new Set([
    'user',
    'assistant',
    'system',
    'unknown'
]);

function isPlainObject(value) {
    if (value === null || typeof value !== 'object') {
        return false;
    }

    const prototype = Object.getPrototypeOf(value);

    return prototype === Object.prototype || prototype === null;
}

function deepFreeze(value) {
    if (
        value === null ||
        typeof value !== 'object' ||
        Object.isFrozen(value)
    ) {
        return value;
    }

    for (const nestedValue of Object.values(value)) {
        deepFreeze(nestedValue);
    }

    return Object.freeze(value);
}

function validateSchema(schema) {
    if (!isPlainObject(schema) || schema.type !== 'object') {
        throw new Error(
            'Схема входных данных должна иметь type: object.'
        );
    }

    if (
        schema.properties !== undefined &&
        !isPlainObject(schema.properties)
    ) {
        throw new Error(
            'Свойство properties должно быть объектом.'
        );
    }

    if (
        schema.required !== undefined &&
        (
            !Array.isArray(schema.required) ||
            !schema.required.every(
                field => typeof field === 'string' && field.trim()
            )
        )
    ) {
        throw new Error(
            'Свойство required должно быть массивом имён полей.'
        );
    }

    const properties = schema.properties ?? {};

    for (const [name, rule] of Object.entries(properties)) {
        if (!name.trim() || !isPlainObject(rule)) {
            throw new Error(
                `Некорректное описание поля "${name}".`
            );
        }

        if (
            !['string', 'number', 'integer', 'boolean'].includes(rule.type)
        ) {
            throw new Error(
                `Неподдерживаемый тип поля "${name}".`
            );
        }

        if (
            rule.nonEmpty !== undefined &&
            (
                typeof rule.nonEmpty !== 'boolean' ||
                (rule.nonEmpty && rule.type !== 'string')
            )
        ) {
            throw new Error(
                `Некорректное ограничение nonEmpty для поля "${name}".`
            );
        }

        if (
            rule.enum !== undefined &&
            (
                !Array.isArray(rule.enum) ||
                rule.enum.length === 0
            )
        ) {
            throw new Error(
                `Некорректный список enum для поля "${name}".`
            );
        }

        if (
            rule.type === 'string' &&
            (
                (
                    rule.minLength !== undefined &&
                    (!Number.isInteger(rule.minLength) ||
                        rule.minLength < 0)
                ) ||
                (
                    rule.maxLength !== undefined &&
                    (!Number.isInteger(rule.maxLength) ||
                        rule.maxLength < 0)
                ) ||
                (
                    rule.minLength !== undefined &&
                    rule.maxLength !== undefined &&
                    rule.minLength > rule.maxLength
                )
            )
        ) {
            throw new Error(
                `Некорректные ограничения длины поля "${name}".`
            );
        }

        if (
            ['number', 'integer'].includes(rule.type) &&
            (
                (rule.min !== undefined &&
                    !Number.isFinite(rule.min)) ||
                (rule.max !== undefined &&
                    !Number.isFinite(rule.max)) ||
                (
                    rule.min !== undefined &&
                    rule.max !== undefined &&
                    rule.min > rule.max
                )
            )
        ) {
            throw new Error(
                `Некорректные числовые ограничения поля "${name}".`
            );
        }
    }

    for (const field of schema.required ?? []) {
        if (!Object.hasOwn(properties, field)) {
            throw new Error(
                `Обязательное поле "${field}" отсутствует в properties.`
            );
        }
    }

    return schema;
}

function validateInput(input, schema) {
    if (!isPlainObject(input)) {
        return 'Входные данные должны быть обычным объектом.';
    }

    if (!schema) {
        return null;
    }

    const properties = schema.properties ?? {};

    for (const field of schema.required ?? []) {
        if (!Object.hasOwn(input, field)) {
            return `Отсутствует обязательное поле "${field}".`;
        }
    }

    if (schema.additionalProperties === false) {
        for (const field of Object.keys(input)) {
            if (!Object.hasOwn(properties, field)) {
                return `Неизвестное поле "${field}".`;
            }
        }
    }

    for (const [field, value] of Object.entries(input)) {
        if (!Object.hasOwn(properties, field)) {
            continue;
        }

        const rule = properties[field];

        let validType = false;

        switch (rule.type) {
            case 'string':
                validType = typeof value === 'string';
                break;

            case 'number':
                validType =
                    typeof value === 'number' &&
                    Number.isFinite(value);
                break;

            case 'integer':
                validType = Number.isSafeInteger(value);
                break;

            case 'boolean':
                validType = typeof value === 'boolean';
                break;
        }

        if (!validType) {
            return `Поле "${field}" должно иметь тип ${rule.type}.`;
        }

        if (
            rule.type === 'string' &&
            rule.nonEmpty === true &&
            value.trim().length === 0
        ) {
            return `Поле "${field}" не должно быть пустым.`;
        }

        if (
            rule.type === 'string' &&
            rule.minLength !== undefined &&
            value.length < rule.minLength
        ) {
            return `Поле "${field}" слишком короткое.`;
        }

        if (
            rule.type === 'string' &&
            rule.maxLength !== undefined &&
            value.length > rule.maxLength
        ) {
            return `Поле "${field}" слишком длинное.`;
        }

        if (
            ['number', 'integer'].includes(rule.type) &&
            rule.min !== undefined &&
            value < rule.min
        ) {
            return `Значение поля "${field}" меньше допустимого.`;
        }

        if (
            ['number', 'integer'].includes(rule.type) &&
            rule.max !== undefined &&
            value > rule.max
        ) {
            return `Значение поля "${field}" больше допустимого.`;
        }

        if (
            rule.enum !== undefined &&
            !rule.enum.includes(value)
        ) {
            return `Недопустимое значение поля "${field}".`;
        }
    }

    return null;
}

function validateExecutionContext(context = {}) {
    if (!isPlainObject(context)) {
        throw new TypeError(
            'Контекст выполнения должен быть обычным объектом.'
        );
    }

    for (const key of Object.keys(context)) {
        if (key !== 'actor') {
            throw new TypeError(
                `Неизвестное поле контекста: "${key}".`
            );
        }
    }

    const actor = context.actor ?? 'unknown';

    if (
        typeof actor !== 'string' ||
        !TRUSTED_ACTORS.has(actor)
    ) {
        throw new TypeError(
            'Некорректный автор выполнения действия.'
        );
    }

    return Object.freeze({ actor });
}

class ActionRegistry {
    #actions;
    #permissionManager;
    #services;

    constructor(permissionManager = null, services = {}) {
        if (
            permissionManager !== null &&
            typeof permissionManager.require !== 'function'
        ) {
            throw new Error(
                'Некорректный менеджер разрешений.'
            );
        }

        if (!isPlainObject(services)) {
            throw new Error(
                'Некорректный объект системных сервисов.'
            );
        }

        this.#actions = new Map();
        this.#permissionManager = permissionManager;
        this.#services = Object.freeze({ ...services });
    }

    register(name, description, handler, options = {}) {
        if (typeof name !== 'string' || !name.trim()) {
            throw new Error(
                'Название действия должно быть непустой строкой.'
            );
        }

        if (typeof description !== 'string') {
            throw new Error(
                'Описание действия должно быть строкой.'
            );
        }

        if (typeof handler !== 'function') {
            throw new Error(
                `Обработчик действия "${name}" должен быть функцией.`
            );
        }

        if (!isPlainObject(options)) {
            throw new Error(
                'Параметры регистрации должны быть объектом.'
            );
        }

        const normalizedName = name.trim().toLowerCase();

        if (this.#actions.has(normalizedName)) {
            throw new Error(
                `Действие "${normalizedName}" уже зарегистрировано.`
            );
        }

        const permission = options.permission ?? null;

        if (
            permission !== null &&
            (
                typeof permission !== 'string' ||
                !permission.trim()
            )
        ) {
            throw new Error(
                'Некорректное название разрешения действия.'
            );
        }

        const inputSchema = options.inputSchema
            ? deepFreeze(
                structuredClone(
                    validateSchema(
                        structuredClone(options.inputSchema)
                    )
                )
            )
            : null;

        this.#actions.set(normalizedName, {
            name: normalizedName,
            description,
            handler,
            permission: permission
                ? permission.trim().toLowerCase()
                : null,
            inputSchema
        });
    }

    async execute(name, input = {}, context = {}) {
        if (typeof name !== 'string' || !name.trim()) {
            return failure(
                ERROR_CODES.INVALID_INPUT,
                'Название действия должно быть непустой строкой.'
            );
        }

        const normalizedName = name.trim().toLowerCase();
        const action = this.#actions.get(normalizedName);

        if (!action) {
            return failure(
                ERROR_CODES.ACTION_NOT_FOUND,
                `Действие "${normalizedName}" не найдено.`
            );
        }

        let executionContext;

        try {
            executionContext = validateExecutionContext(context);
        } catch (error) {
            return failure(
                ERROR_CODES.INVALID_INPUT,
                error.message
            );
        }

        const inputError = validateInput(
            input,
            action.inputSchema
        );

        if (inputError) {
            return failure(
                ERROR_CODES.INVALID_INPUT,
                inputError
            );
        }

        if (action.permission) {
            if (!this.#permissionManager) {
                return failure(
                    ERROR_CODES.PERMISSION_MANAGER_UNAVAILABLE,
                    'Менеджер разрешений недоступен.'
                );
            }

            try {
                this.#permissionManager.require(
                    action.permission
                );
            } catch (error) {
                return failure(
                    ERROR_CODES.PERMISSION_DENIED,
                    error.message || 'Доступ к действию запрещён.'
                );
            }
        }

        try {
            const result = await action.handler({
                input,
                services: this.#services,
                context: executionContext
            });

            return success(result);
        } catch (error) {
            return handleError(
                error,
                ERROR_CODES.ACTION_FAILED,
                `Не удалось выполнить действие "${normalizedName}".`
            );
        }
    }

    getAll() {
        return Array.from(this.#actions.values()).map(action => ({
            name: action.name,
            description: action.description,
            permission: action.permission
        }));
    }
}

module.exports = ActionRegistry;









