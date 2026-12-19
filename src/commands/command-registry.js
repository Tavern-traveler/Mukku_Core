
'use strict';

const { success, failure, ERROR_CODES } = require('../core/result');
const { handleError } = require('../core/error-handler');

class CommandRegistry {
    constructor(permissionManager = null) {
        this.commands = new Map();
        this.permissionManager = permissionManager;
    }

    register(name, description, handler, options = {}) {
        if (typeof name !== 'string' || !name.trim()) {
            throw new Error('Название команды должно быть непустой строкой.');
        }

        if (typeof handler !== 'function') {
            throw new Error(`Обработчик команды "${name}" должен быть функцией.`);
        }

        const normalizedName = name.trim().toLowerCase();

        if (this.commands.has(normalizedName)) {
            throw new Error(`Команда "${normalizedName}" уже зарегистрирована.`);
        }

        const permission = options.permission ?? null;

        if (
            permission !== null &&
            (typeof permission !== 'string' || !permission.trim())
        ) {
            throw new Error('Некорректное название разрешения.');
        }

        this.commands.set(normalizedName, {
            name: normalizedName,
            description,
            handler,
            permission: permission ? permission.trim().toLowerCase() : null
        });
    }

    
    async execute(name, context = {}) {
        const normalizedName = String(name).trim().toLowerCase();
        const command = this.commands.get(normalizedName);

        if (!command) {
            return failure(
                ERROR_CODES.COMMAND_NOT_FOUND,
                `Команда "${normalizedName}" не найдена.`
            );
        }

        // Проверяем разрешение до запуска обработчика.
        if (command.permission) {
            if (!this.permissionManager) {
                return failure(
                    ERROR_CODES.PERMISSION_MANAGER_UNAVAILABLE,
                    'Менеджер разрешений не подключён.'
                );
            }

            try {
                this.permissionManager.require(command.permission);
            } catch (error) {
                return failure(
                    ERROR_CODES.PERMISSION_DENIED,
                    error.message
                );
            }
        }

             // Выполняем команду.
        try {
            const result = await command.handler(context);

            return success(result);
        } catch (error) {
            return handleError(
                error,
                ERROR_CODES.COMMAND_FAILED,
                `Ошибка выполнения команды "${normalizedName}".`
            );
        }
    }


    getAll() {
        return Array.from(this.commands.values()).map(command => ({
            name: command.name,
            description: command.description,
            permission: command.permission
        }));
    }
}

module.exports = CommandRegistry;







