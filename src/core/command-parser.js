
'use strict';

function parseCommand(line) {
    if (typeof line !== 'string') {
        throw new TypeError('Команда должна быть строкой.');
    }

    const normalizedLine = line.trim();

    if (!normalizedLine) {
        return {
            name: '',
            arguments: ''
        };
    }

    const separatorIndex = normalizedLine.search(/\s/);

    if (separatorIndex === -1) {
        return {
            name: normalizedLine,
            arguments: ''
        };
    }

    return {
        name: normalizedLine.slice(0, separatorIndex),
        arguments: normalizedLine.slice(separatorIndex).trim()
    };
}

module.exports = parseCommand;




/*
### `src/core/command-parser.js`

Модуль реализует базовый разбор строк командной строки.

Функция `parseCommand(line)` проверяет тип входных данных, удаляет пробелы по краям и разделяет строку на два поля:
- `name` — имя команды;
- `arguments` — оставшаяся строка аргументов.

Пустой ввод возвращает пустые значения обоих полей. Нестроковые входные данные вызывают `TypeError`.

Парсер использует первый пробельный символ в качестве разделителя. Остальная часть строки сохраняется без дополнительного разбиения, что позволяет передавать аргументы, содержащие пробелы и JSON.

**Ограничения:**
- Не разбирает аргументы на отдельные токены.
- Не обрабатывает кавычки и экранирование.
- Не проверяет существование команды.
- Не выполняет команды и не взаимодействует с реестрами.

**Связи:** используется модулем `src/core/command-line.js` перед передачей команды в `CommandRegistry`.
*/