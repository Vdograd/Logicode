document.addEventListener("DOMContentLoaded", () => {
  // Инициализация CodeMirror
  const codeEditor = document.getElementById("codeEditor")
  let editor

  // Объявляем shellOutput
  const shellOutput = document.getElementById("shellOutput")
  const codeOutput = document.getElementById("codeOutput")

  // Максимальное количество строк в консоли для оптимизации памяти
  const MAX_CONSOLE_LINES = 200

  if (codeEditor) {
    // Определяем режим на основе языка
    const editorLanguage = document.querySelector(".editor-language").textContent.trim().toLowerCase()
    let mode

    switch (editorLanguage) {
      case "python":
        mode = "python"
        break
      case "javascript":
        mode = "javascript"
        break
      case "html":
        mode = "htmlmixed"
        break
      case "css":
        mode = "css"
        break
      case "java":
        mode = "clike"
        break
      case "cpp":
        mode = "clike"
        break
      case "php":
        mode = "php"
        break
      case "ruby":
        mode = "ruby"
        break
      default:
        mode = "text/plain"
    }

    // Создаем экземпляр редактора
    if (typeof CodeMirror !== "undefined") {
      editor = CodeMirror.fromTextArea(codeEditor, {
        mode: mode,
        theme: "dracula",
        lineNumbers: true,
        indentUnit: 4,
        tabSize: 4,
        indentWithTabs: false,
        lineWrapping: true,
        autoCloseBrackets: true,
        matchBrackets: true,
        autoCloseTags: true,
        extraKeys: {
          Tab: (cm) => {
            cm.replaceSelection("    ", "end")
          },
        },
      })

      // Устанавливаем размер редактора
      editor.setSize("100%", "100%")

      // Добавляем анимацию при загрузке
      editor.getWrapperElement().style.opacity = "0"
      setTimeout(() => {
        editor.getWrapperElement().style.transition = "opacity 0.5s ease"
        editor.getWrapperElement().style.opacity = "1"
      }, 100)
    } else {
      console.error("CodeMirror is not loaded.")
    }
  }

  // Кнопка "Назад"
  const backButton = document.getElementById("backButton")
  if (backButton) {
    backButton.addEventListener("click", () => {
      // Проверяем, есть ли несохраненные изменения
      if (editor && editor.isClean && !editor.isClean()) {
        if (confirm("У вас есть несохраненные изменения. Вы уверены, что хотите вернуться?")) {
          window.location.href = "/templates"
        }
      } else {
        window.location.href = "/templates"
      }
    })
  }

  // Кнопка "Сохранить"
  const saveButton = document.getElementById("saveButton")
  if (saveButton && editor) {
    saveButton.addEventListener("click", () => {
      // Добавляем анимацию нажатия
      addRippleEffect(saveButton)

      const templateId = window.location.pathname.split("/").pop()
      const content = editor.getValue()

      // Отправляем данные на сервер
      fetch(`/api/templates/save/${templateId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          content: content,
        }),
      })
        .then((response) => response.json())
        .then((data) => {
          if (data.success) {
            // Отмечаем, что изменения сохранены
            editor.markClean()

            // Показываем уведомление
            showNotification("Шаблон успешно сохранен", "success")
          } else {
            showNotification("Ошибка при сохранении: " + data.message, "error")
          }
        })
        .catch((error) => {
          console.error("Ошибка:", error)
          showNotification("Произошла ошибка при сохранении", "error")
        })
    })
  }

  // Флаг для отслеживания состояния выполнения кода
  let isCodeRunning = false
  // Идентификатор для EventSource
  let outputEventSource = null

  // Изменяем обработчик кнопки "Запустить код"
  const runCodeButton = document.getElementById("runCodeButton")

  if (runCodeButton && editor && codeOutput) {
    runCodeButton.addEventListener("click", () => {
      // Проверяем текущее состояние кнопки
      if (runCodeButton.getAttribute("data-state") === "stop") {
        // Если кнопка в режиме "Остановить", останавливаем выполнение
        const templateId = window.location.pathname.split("/").pop()

        fetch(`/api/templates/stop`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            template_id: templateId,
          }),
        })
          .then((response) => response.json())
          .then((data) => {
            if (data.success) {
              // Добавляем сообщение об остановке в консоль
              appendToConsole(codeOutput, "Выполнение кода остановлено пользователем", "error")

              // Возвращаем кнопку в режим "Запустить"
              setRunButtonState("run")
              isCodeRunning = false

              // Закрываем EventSource, если он открыт
              if (outputEventSource) {
                outputEventSource.close()
                outputEventSource = null
              }

              // Добавляем интерактивную консоль, если её нет
              if (!codeOutput.querySelector(".console-input-line")) {
                createInteractiveConsole(codeOutput, "code")
              }
            }
          })
          .catch((error) => {
            console.error("Ошибка при остановке кода:", error)
          })

        return
      }

      // Добавляем анимацию нажатия
      addRippleEffect(runCodeButton)

      const templateId = window.location.pathname.split("/").pop()
      const code = editor.getValue()
      const language = document.querySelector(".editor-language").textContent.trim().toLowerCase()

      // Очищаем консоль перед запуском
      codeOutput.innerHTML = '<div class="output-line"><span class="output">Выполнение кода...</span></div>'

      // Меняем кнопку на "Остановить код"
      setRunButtonState("stop")
      isCodeRunning = true

      // Отправляем код на сервер для выполнения
      fetch(`/api/templates/run`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          template_id: templateId,
          code: code,
          language: language,
        }),
      })
        .then((response) => response.json())
        .then((data) => {
          if (data.success) {
            // Очищаем консоль перед выводом результата
            codeOutput.innerHTML = ""

            // Устанавливаем EventSource для получения потокового вывода
            if (data.running) {
              setupOutputEventSource(templateId)
            } else {
              // Если процесс уже завершился, просто отображаем результат
              if (data.output) {
                appendToConsole(codeOutput, data.output, "output")
              }
              if (data.error) {
                appendToConsole(codeOutput, data.error, "error")
              }

              // Возвращаем кнопку в режим "Запустить"
              setRunButtonState("run")
              isCodeRunning = false

              // Добавляем интерактивную консоль
              createInteractiveConsole(codeOutput, "code")
            }
          } else {
            codeOutput.innerHTML = `<div class="output-line"><span class="error">Ошибка: ${escapeHtml(data.message)}</span></div>`
            // Возвращаем кнопку в режим "Запустить"
            setRunButtonState("run")
            isCodeRunning = false
            // Добавляем интерактивную консоль после ошибки
            createInteractiveConsole(codeOutput, "code")
          }
        })
        .catch((error) => {
          console.error("Ошибка:", error)
          codeOutput.innerHTML = `<div class="output-line"><span class="error">Произошла ошибка при выполнении кода</span></div>`
          // Возвращаем кнопку в режим "Запустить"
          setRunButtonState("run")
          isCodeRunning = false
          // Добавляем интерактивную консоль после ошибки
          createInteractiveConsole(codeOutput, "code")
        })
    })
  }

  // Функция для настройки EventSource для потокового вывода
  function setupOutputEventSource(templateId) {
    // Закрываем предыдущий EventSource, если он существует
    if (outputEventSource) {
      outputEventSource.close()
    }

    // Создаем новый EventSource
    outputEventSource = new EventSource(`/api/templates/stream/${templateId}`)

    // Обработчик для получения данных вывода
    // Создаем буфер для накопления вывода
    let outputBuffer = ""
    let bufferTimer = null

    outputEventSource.addEventListener("output", (event) => {
      const data = JSON.parse(event.data)
      if (data.output) {
        // Добавляем вывод в буфер
        outputBuffer += data.output

        // Очищаем предыдущий таймер, если он был
        if (bufferTimer) {
          clearTimeout(bufferTimer)
        }

        // Устанавливаем таймер для обновления консоли
        bufferTimer = setTimeout(() => {
          // Обновляем консоль с накопленным выводом
          appendToConsole(codeOutput, outputBuffer, "output", true)
          // Очищаем буфер
          outputBuffer = ""
        }, 100) // Обновляем каждые 100 мс
      }
    })

    // Аналогично изменяем обработчик для ошибок
    // Создаем буфер для накопления ошибок
    let errorBuffer = ""
    let errorBufferTimer = null

    outputEventSource.addEventListener("error_output", (event) => {
      const data = JSON.parse(event.data)
      if (data.error) {
        // Добавляем ошибку в буфер
        errorBuffer += data.error

        // Очищаем предыдущий таймер, если он был
        if (errorBufferTimer) {
          clearTimeout(errorBufferTimer)
        }

        // Устанавливаем таймер для обновления консоли
        errorBufferTimer = setTimeout(() => {
          // Обновляем консоль с накопленными ошибками
          appendToConsole(codeOutput, errorBuffer, "error", false)
          // Очищаем буфер
          errorBuffer = ""
        }, 100) // Обновляем каждые 100 мс
      }
    })

    // Добавляем очистку буферов при завершении выполнения
    outputEventSource.addEventListener("end", (event) => {
      // Очищаем таймеры
      if (bufferTimer) {
        clearTimeout(bufferTimer)
      }
      if (errorBufferTimer) {
        clearTimeout(errorBufferTimer)
      }

      // Выводим оставшиеся данные в буферах
      if (outputBuffer) {
        appendToConsole(codeOutput, outputBuffer, "output", false)
        outputBuffer = ""
      }
      if (errorBuffer) {
        appendToConsole(codeOutput, errorBuffer, "error", false)
        errorBuffer = ""
      }

      // Закрываем EventSource
      outputEventSource.close()
      outputEventSource = null

      // Возвращаем кнопку в режим "Запустить"
      setRunButtonState("run")
      isCodeRunning = false

      // Добавляем интерактивную консоль, если её нет
      if (!codeOutput.querySelector(".console-input-line")) {
        createInteractiveConsole(codeOutput, "code")
      }
    })

    // Обработчик ошибок EventSource
    outputEventSource.onerror = (error) => {
      console.error("EventSource error:", error)
      outputEventSource.close()
      outputEventSource = null

      // Возвращаем кнопку в режим "Запустить"
      setRunButtonState("run")
      isCodeRunning = false

      // Добавляем интерактивную консоль, если её нет
      if (!codeOutput.querySelector(".console-input-line")) {
        createInteractiveConsole(codeOutput, "code")
      }
    }
  }

  // Функция для добавления текста в консоль с оптимизацией памяти
  function appendToConsole(consoleElement, text, className, clearFirst = false) {
    // Если нужно очистить консоль перед добавлением
    if (clearFirst) {
      consoleElement.innerHTML = ""
    }

    // Разбиваем текст на строки
    const lines = text.split("\n")

    // Если количество строк превышает лимит, берем только последние MAX_CONSOLE_LINES строк
    let linesToShow = lines
    if (lines.length > MAX_CONSOLE_LINES) {
      linesToShow = lines.slice(-MAX_CONSOLE_LINES)

      // Добавляем уведомление о том, что часть вывода была скрыта
      const notice = document.createElement("div")
      notice.className = "output-line truncated-notice"
      notice.innerHTML = `<span class="warning">⚠️ Вывод слишком большой. Показаны только последние ${MAX_CONSOLE_LINES} строк из ${lines.length}.</span>`

      // Очищаем консоль и добавляем уведомление
      consoleElement.innerHTML = ""
      consoleElement.appendChild(notice)
    }

    // Создаем HTML для всех строк сразу, вместо добавления по одной
    const htmlContent = linesToShow
      .map((line) => `<div class="output-line"><span class="${className}">${escapeHtml(line)}</span></div>`)
      .join("")

    // Добавляем все строки одним обновлением DOM
    const tempDiv = document.createElement("div")
    tempDiv.innerHTML = htmlContent

    // Используем DocumentFragment для оптимизации DOM-операций
    const fragment = document.createDocumentFragment()
    while (tempDiv.firstChild) {
      fragment.appendChild(tempDiv.firstChild)
    }

    consoleElement.appendChild(fragment)

    // Прокручиваем консоль вниз
    consoleElement.scrollTop = consoleElement.scrollHeight
  }

  // Функция для изменения состояния кнопки запуска/остановки
  function setRunButtonState(state) {
    const runCodeButton = document.getElementById("runCodeButton")

    if (!runCodeButton) return

    if (state === "run") {
      runCodeButton.innerHTML = '<i class="fas fa-play"></i> Запустить код'
      runCodeButton.classList.remove("stop-button")
      runCodeButton.classList.add("run-code-button")
      runCodeButton.setAttribute("data-state", "run")
    } else if (state === "stop") {
      runCodeButton.innerHTML = '<i class="fas fa-stop"></i> Остановить код'
      runCodeButton.classList.remove("run-code-button")
      runCodeButton.classList.add("stop-button")
      runCodeButton.setAttribute("data-state", "stop")
    }
  }

  // Функция для создания интерактивной консоли
  function createInteractiveConsole(consoleOutput, type) {
    // Проверяем, есть ли уже строка ввода
    if (consoleOutput.querySelector(".console-input-line")) {
      return
    }

    // Создаем строку ввода
    const inputLine = document.createElement("div")
    inputLine.className = "console-input-line"

    // Разные промпты для разных консолей
    const promptSymbol = type === "shell" ? "$" : ">"

    inputLine.innerHTML = `
      <span class="console-prompt">${promptSymbol}</span>
      <span class="console-input-text" contenteditable="true"></span>
      <span class="console-cursor"></span>
    `
    consoleOutput.appendChild(inputLine)

    // Получаем элемент для ввода
    const inputText = inputLine.querySelector(".console-input-text")
    const cursor = inputLine.querySelector(".console-cursor")

    // Фокусируемся на вводе
    inputText.focus()

    // Скрываем курсор при вводе
    inputText.addEventListener("input", () => {
      cursor.style.display = "none"
    })

    // Показываем курсор при потере фокуса
    inputText.addEventListener("blur", () => {
      cursor.style.display = "inline-block"
    })

    // Обработка ввода
    inputText.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault()

        // Получаем введенный текст
        const input = inputText.textContent.trim()

        // Создаем новую строку с введенным текстом (неизменяемую)
        const completedInputLine = document.createElement("div")
        completedInputLine.className = "console-line"
        completedInputLine.innerHTML = `<span class="console-prompt">${promptSymbol}</span><span class="console-text">${escapeHtml(input)}</span>`

        // Заменяем строку ввода на завершенную строку
        consoleOutput.replaceChild(completedInputLine, inputLine)

        // Отправляем ввод на сервер
        const templateId = window.location.pathname.split("/").pop()

        // Добавляем индикатор загрузки
        const loadingElement = document.createElement("div")
        loadingElement.className = "output-line"
        loadingElement.innerHTML = '<span class="output"><i class="fas fa-spinner fa-spin"></i> Выполнение...</span>'
        consoleOutput.appendChild(loadingElement)

        fetch(`/api/templates/input`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            template_id: templateId,
            input: input,
            is_shell: type === "shell",
          }),
        })
          .then((response) => response.json())
          .then((data) => {
            // Удаляем индикатор загрузки
            consoleOutput.removeChild(loadingElement)

            if (data.success) {
              // Отображаем результат
              if (data.output) {
                appendToConsole(consoleOutput, data.output, "output")
              }
              if (data.error) {
                appendToConsole(consoleOutput, data.error, "error")
              }
            } else {
              appendToConsole(consoleOutput, data.message || "Ошибка при обработке команды", "error")
            }

            // Создаем новую строку ввода
            createInteractiveConsole(consoleOutput, type)
          })
          .catch((error) => {
            console.error("Ошибка:", error)

            // Удаляем индикатор загрузки
            consoleOutput.removeChild(loadingElement)

            appendToConsole(consoleOutput, `Ошибка при обработке ввода: ${error.message}`, "error")

            // Создаем новую строку ввода
            createInteractiveConsole(consoleOutput, type)
          })
      }
    })
  }

  // Кнопки очистки консолей
  const clearCodeConsole = document.getElementById("clearCodeConsole")
  const clearShellConsole = document.getElementById("clearShellConsole")

  if (clearCodeConsole && codeOutput) {
    clearCodeConsole.addEventListener("click", () => {
      // Добавляем анимацию нажатия
      addRippleEffect(clearCodeConsole)

      // Очищаем консоль с анимацией
      codeOutput.style.opacity = "0"
      setTimeout(() => {
        codeOutput.innerHTML = ""
        codeOutput.style.opacity = "1"
        // Добавляем интерактивную консоль после очистки
        createInteractiveConsole(codeOutput, "code")
      }, 300)
    })
  }

  if (clearShellConsole && shellOutput) {
    clearShellConsole.addEventListener("click", () => {
      // Добавляем анимацию нажатия
      addRippleEffect(clearShellConsole)

      // Очищаем консоль с анимацией
      shellOutput.style.opacity = "0"
      setTimeout(() => {
        shellOutput.innerHTML = ""
        shellOutput.style.opacity = "1"
        // Добавляем интерактивную консоль после очистки
        createInteractiveConsole(shellOutput, "shell")
      }, 300)
    })
  }

  // Кнопки развертывания консолей
  const maximizeCodeConsole = document.getElementById("maximizeCodeConsole")
  const maximizeShellConsole = document.getElementById("maximizeShellConsole")
  const codeConsole = document.getElementById("codeConsole")
  const shellConsole = document.getElementById("shellConsole")

  if (maximizeCodeConsole && codeConsole) {
    maximizeCodeConsole.addEventListener("click", () => {
      // Добавляем анимацию нажатия
      addRippleEffect(maximizeCodeConsole)

      // Переключаем класс для развертывания/свертывания
      codeConsole.classList.toggle("maximized")

      // Меняем иконку
      const icon = maximizeCodeConsole.querySelector("i")
      if (codeConsole.classList.contains("maximized")) {
        icon.className = "fas fa-compress-alt"
        maximizeCodeConsole.title = "Свернуть"
      } else {
        icon.className = "fas fa-expand-alt"
        maximizeCodeConsole.title = "Развернуть"
      }
    })
  }

  if (maximizeShellConsole && shellConsole) {
    maximizeShellConsole.addEventListener("click", () => {
      // Добавляем анимацию нажатия
      addRippleEffect(maximizeShellConsole)

      // Переключаем класс для развертывания/свертывания
      shellConsole.classList.toggle("maximized")

      // Меняем иконку
      const icon = maximizeShellConsole.querySelector("i")
      if (shellConsole.classList.contains("maximized")) {
        icon.className = "fas fa-compress-alt"
        maximizeShellConsole.title = "Свернуть"
      } else {
        icon.className = "fas fa-expand-alt"
        maximizeShellConsole.title = "Развернуть"
      }
    })
  }

  // Инициализация консолей при загрузке страницы
  if (codeOutput) {
    createInteractiveConsole(codeOutput, "code")
  }

  if (shellOutput) {
    createInteractiveConsole(shellOutput, "shell")
  }

  // Функция для отображения уведомлений
  function showNotification(message, type = "info") {
    const notification = document.createElement("div")
    notification.className = `notification ${type}`
    notification.textContent = message

    document.body.appendChild(notification)

    // Анимация появления
    setTimeout(() => {
      notification.classList.add("show")
    }, 10)

    // Автоматическое скрытие через 3 секунды
    setTimeout(() => {
      notification.classList.remove("show")
      setTimeout(() => {
        notification.remove()
      }, 300)
    }, 3000)
  }

  // Функция для экранирования HTML
  function escapeHtml(text) {
    if (text === undefined || text === null) return ""
    const div = document.createElement("div")
    div.textContent = text
    return div.innerHTML
  }

  // Функция для добавления эффекта волны при нажатии
  function addRippleEffect(element) {
    // Удаляем предыдущий эффект, если он есть
    const oldRipple = element.querySelector(".ripple")
    if (oldRipple) {
      oldRipple.remove()
    }

    // Создаем новый элемент для эффекта
    const ripple = document.createElement("span")
    ripple.className = "ripple"
    element.appendChild(ripple)

    // Запускаем анимацию
    ripple.style.animation = "none"
    setTimeout(() => {
      ripple.style.animation = ""
    }, 10)

    // Удаляем эффект после завершения анимации
    setTimeout(() => {
      ripple.remove()
    }, 600)
  }

  // Переключение вкладок для мобильных устройств
  const consoleTabs = document.querySelectorAll(".console-tab")
  if (consoleTabs.length > 0) {
    consoleTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        // Удаляем класс active у всех вкладок
        consoleTabs.forEach((t) => t.classList.remove("active"))

        // Добавляем класс active текущей вкладке
        tab.classList.add("active")

        // Скрываем все консоли
        const consoles = document.querySelectorAll(".output-console")
        consoles.forEach((c) => c.classList.remove("active"))

        // Показываем нужную консоль
        const targetId = tab.getAttribute("data-target")
        const targetConsole = document.getElementById(targetId)
        if (targetConsole) {
          targetConsole.classList.add("active")
        }
      })
    })
  }
})
