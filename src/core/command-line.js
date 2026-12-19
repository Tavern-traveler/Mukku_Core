
'use strict';

const readline = require('node:readline');
const parseCommand = require('./command-parser');

class CommandLine {
    constructor(application, registry) {
        this.application = application;
        this.registry = registry;
        this.rl = null;
        this.isClosing = false;
    }

    async processLine(line) {
        const parsed = parseCommand(line);

        if (!parsed.name) {
            return null;
        }

        return this.registry.execute(parsed.name, {
            application: this.application,
            registry: this.registry,
            arguments: parsed.arguments,
            close: () => this.close()
        });
    }

    async start() {
        this.rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout,
            prompt: 'Микки> '
        });

        this.rl.on('SIGINT', () => {
            console.log('\nПолучен Ctrl+C. Завершаю работу...');
            this.close();
        });

        this.rl.on('close', () => {
            this.isClosing = true;
        });

        console.log('Введи «помощь», чтобы увидеть команды.');
        this.rl.prompt();

        for await (const line of this.rl) {
            let execution;

            try {
                execution = await this.processLine(line);
            } catch (error) {
                console.error('Ошибка обработки команды:', error.message);
            }

            if (execution) {
                if (execution.success) {
                    if (
                        execution.result !== undefined &&
                        execution.result !== null
                    ) {
                        console.log(execution.result);
                    }
                } else {
                    console.log(execution.message);
                }
            }

            if (!this.isClosing) {
                this.rl.prompt();
            }
        }
    }

    close() {
        if (!this.rl || this.isClosing) {
            return;
        }

        this.isClosing = true;
        this.rl.close();
    }
}

module.exports = CommandLine;






/*
src/core/command-line.js

Модуль реализует интерактивный интерфейс командной строки Микки на основе встроенного модуля Node.js readline.

Класс CommandLine принимает экземпляр приложения и реестр команд. Метод start() создаёт интерфейс ввода, обрабатывает пользовательские команды, выводит результаты выполнения и поддерживает завершение работы через команду закрытия или Ctrl+C.

Метод processLine() передаёт введённую строку парсеру command-parser.js, после чего направляет разобранную команду в CommandRegistry.execute(). Обработчику команды передаётся контекст с приложением, реестром, аргументами и функцией закрытия интерфейса.

Метод close() закрывает интерфейс и предотвращает повторное закрытие. Состояние завершения отслеживается через isClosing.

Особенности и ограничения:

Модуль отвечает за ввод и вывод, а не за реализацию команд.

Ошибки выполнения перехватываются и выводятся в терминал.

Повторный вызов start() не защищён от создания нескольких интерфейсов.

Повторное использование экземпляра после закрытия не предусмотрено текущей реализацией.

Диагностический вывод ошибок ограничен сообщением error.message.

Связи: readline, command-parser.js, command-registry.js, application.js и обработчики зарегистрированных команд.
*/