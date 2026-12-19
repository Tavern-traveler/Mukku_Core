
'use strict';

class PermissionManager {
    constructor(initialPermissions = [], auditLogger = null) {
        this.permissions = new Set();

        if (
            auditLogger !== null &&
            typeof auditLogger !== 'function'
        ) {
            throw new Error('Некорректный модуль аудита.');
        }

        this.auditLogger = auditLogger;

        for (const permission of initialPermissions) {
            this.grant(permission);
        }
    }

    validatePermission(permission) {
        if (
            typeof permission !== 'string' ||
            !permission.trim()
        ) {
            throw new Error('Название разрешения должно быть непустой строкой.');
        }

        return permission.trim().toLowerCase();
    }

    grant(permission) {
        const normalized = this.validatePermission(permission);

        if (this.permissions.has(normalized)) {
            return false;
        }

        // Сначала фиксируем событие, затем выдаём право.
        if (this.auditLogger) {
            this.auditLogger('permission.granted', {
                permission: normalized
            });
        }

        this.permissions.add(normalized);

        return true;
    }

    revoke(permission) {
        const normalized = this.validatePermission(permission);

        if (!this.permissions.has(normalized)) {
            return false;
        }

        // Если журналирование не удалось, право остаётся активным.
        if (this.auditLogger) {
            this.auditLogger('permission.revoked', {
                permission: normalized
            });
        }

        return this.permissions.delete(normalized);
    }

    isAllowed(permission) {
        const normalized = this.validatePermission(permission);
        return this.permissions.has(normalized);
    }

    require(permission) {
        if (!this.isAllowed(permission)) {
            throw new Error(
                `Доступ запрещён. Отсутствует разрешение: ${permission}`
            );
        }

        return true;
    }

    getAll() {
        return Array.from(this.permissions);
    }
}

module.exports = PermissionManager;



