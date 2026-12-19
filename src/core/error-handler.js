
'use strict';

const logger = require('./logger');
const { failure, ERROR_CODES } = require('./result');

function getErrorDetails(error) {
    try {
        if (error instanceof Error) {
            return {
                name: error.name,
                message: error.message,
                stack: error.stack ?? null
            };
        }

        let message;

        try {
            message = String(error);
        } catch {
            message = 'Не удалось определить описание ошибки.';
        }

        return {
            name: 'UnknownError',
            message,
            stack: null
        };
    } catch {
        return {
            name: 'UnknownError',
            message: 'Не удалось получить сведения об ошибке.',
            stack: null
        };
    }
}


function handleError(
    error,
    code = ERROR_CODES.INTERNAL_ERROR,
    context = ''
) {
    const safeMessage =
        typeof context === 'string' && context.trim()
            ? context.trim()
            : 'Во время выполнения произошла внутренняя ошибка.';

    const details = getErrorDetails(error);

    try {
        const loggingResult = logger.error(safeMessage, details);

        // Перехватываем также ошибки асинхронной записи.
        if (
            loggingResult &&
            typeof loggingResult.catch === 'function'
        ) {
            loggingResult.catch(() => {});
        }
    } catch {
        // Сбой журналирования не должен прерывать обработку ошибки.
    }

    return failure(code, safeMessage);
}


module.exports = {
    handleError
};




/*
### `src/core/error-handler.js`

Модуль централизует обработку внутренних ошибок приложения.

Функция `getErrorDetails(error)` преобразует исключение или другое значение в объект с полями `name`, `message` и `stack`. Предусмотрена обработка нестандартных значений и ошибок при получении их строкового представления.

Функция `handleError(error, code, context)`:
- формирует безопасное сообщение для вызывающего кода;
- получает подробности исходной ошибки;
- передаёт их в `logger.error()`;
- перехватывает синхронные ошибки журналирования и отклонения Promise;
- возвращает стандартизированный результат через `failure()`.

По умолчанию используется `ERROR_CODES.INTERNAL_ERROR`. Если контекстное сообщение отсутствует или некорректно, применяется стандартное сообщение о внутренней ошибке.

**Особенности и ограничения:**
- Подробности ошибки, включая стек вызовов, направляются в журнал, а не включаются в возвращаемое сообщение.
- Асинхронная запись в журнал не ожидается.
- Функция не проверяет содержимое контекстного сообщения на наличие чувствительных данных.
- Корректность переданного кода ошибки зависит от вызывающего модуля.
- Сбой журналирования не должен препятствовать возврату результата обработки ошибки.

**Связи:** `logger.js`, `result.js`; может использоваться другими модулями для унифицированной обработки исключений.
*/