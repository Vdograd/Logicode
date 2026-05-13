document.addEventListener("DOMContentLoaded", () => {
  // DOM Elements
  const chatInput = document.getElementById("chatInput")
  const sendBtn = document.getElementById("sendBtn")
  const uploadBtn = document.getElementById("uploadBtn")
  const fileInput = document.getElementById("fileInput")
  const chatMessages = document.getElementById("chatMessages")
  const toggleChatsBtn = document.getElementById("toggleChatsBtn")
  const chatsSidebar = document.getElementById("chatsSidebar")
  const closeSidebarBtn = document.getElementById("closeSidebarBtn")
  const sidebarOverlay = document.getElementById("sidebarOverlay")
  const newChatBtn = document.getElementById("newChatBtn")
  const chatsList = document.getElementById("chatsList")
  const editTitleBtn = document.getElementById("editTitleBtn")
  const titleModal = document.getElementById("titleModal")
  const closeModalBtn = document.getElementById("closeModalBtn")
  const cancelModalBtn = document.getElementById("cancelModalBtn")
  const saveTitleBtn = document.getElementById("saveTitleBtn")
  const chatTitleInput = document.getElementById("chatTitleInput")
  const chatTitle = document.getElementById("chatTitle")
  const emptyChat = document.getElementById("emptyChat")
  const startChatBtn = document.getElementById("startChatBtn")
  
  // Variables
  let currentChatId = null
  let messageHistory = []
  let isWaitingForResponse = false
  const uploadedFiles = []
  let requestTimeout = null

  // Initialize
  loadChats()

  // Auto-resize textarea
  chatInput.addEventListener("input", function () {
    this.style.height = "auto"
    const maxHeight = window.innerHeight * 0.2 // Максимальная высота 20% от высоты окна
    this.style.height = Math.min(this.scrollHeight, maxHeight) + "px"
    if (this.scrollHeight > maxHeight) {
      this.style.overflowY = "auto"
    } else {
      this.style.overflowY = "hidden"
    }
  })

  // Добавляем обработчик изменения размера окна
  window.addEventListener("resize", () => {
    // Сбрасываем высоту поля ввода при изменении размера окна
    chatInput.style.height = "auto"
    const maxHeight = window.innerHeight * 0.2
    chatInput.style.height = Math.min(chatInput.scrollHeight, maxHeight) + "px"

    // Прокручиваем чат вниз, если есть сообщения
    if (chatMessages.children.length > 0 && !emptyChat.style.display) {
      scrollToBottom()
    }
  })

  // Handle Enter key (send) and Shift+Enter (new line)
  chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  })

  // Send message
  sendBtn.addEventListener("click", sendMessage)

  // Upload file
  uploadBtn.addEventListener("click", () => {
    fileInput.click()
  })

  fileInput.addEventListener("change", handleFileUpload)

  // Toggle chats sidebar
  toggleChatsBtn.addEventListener("click", () => {
    chatsSidebar.classList.add("active")
    sidebarOverlay.classList.add("active")
  })

  // Close sidebar
  closeSidebarBtn.addEventListener("click", closeSidebar)
  sidebarOverlay.addEventListener("click", closeSidebar)

  // New chat
  newChatBtn.addEventListener("click", createNewChat)
  startChatBtn.addEventListener("click", createNewChat)

  // Edit title
  editTitleBtn.addEventListener("click", () => {
    if (!currentChatId) return

    chatTitleInput.value = chatTitle.textContent
    titleModal.classList.add("active")
    chatTitleInput.focus()
  })

  // Close modal
  closeModalBtn.addEventListener("click", closeModal)
  cancelModalBtn.addEventListener("click", closeModal)

  // Save title
  saveTitleBtn.addEventListener("click", saveTitle)

  // Close modal when clicking outside
  titleModal.addEventListener("click", (e) => {
    if (e.target === titleModal) {
      closeModal()
    }
  })
  
  // Functions
  function sendMessage() {
    const message = chatInput.value.trim()
    if (!message || isWaitingForResponse) return

    // Create chat if not exists
    if (!currentChatId) {
      createNewChat(message)
      return
    }

    // Hide empty state
    emptyChat.style.display = "none"

    // Add user message to UI
    addMessageToUI("user", message)

    // Add to history
    messageHistory.push({ role: "user", content: message })

    // Clear input
    chatInput.value = ""
    chatInput.style.height = "auto"

    // Show typing indicator
    showTypingIndicator()

    // Set waiting state
    isWaitingForResponse = true

    // Устанавливаем таймаут для запроса
    if (requestTimeout) {
      clearTimeout(requestTimeout)
    }

    // Отправляем запрос с таймаутом
    const controller = new AbortController()
    const signal = controller.signal

    // Устанавливаем таймаут в 45 секунд
    requestTimeout = setTimeout(() => {
      controller.abort()
      hideTypingIndicator()
      isWaitingForResponse = false
    }, 600000)

    // Send to API
    fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: message,
        chat_id: currentChatId,
        history: messageHistory.slice(-10), // Send last 10 messages for context
      }),
      signal: signal,
    })
      .then((response) => {
        clearTimeout(requestTimeout)
        return response.json()
      })
      .then((data) => {
        // Hide typing indicator
        hideTypingIndicator()

        // Set waiting state
        isWaitingForResponse = false

        if (data.success) {
          let responseText = data.response;
          const pollinationsIndex = responseText.indexOf("https://pollinations.ai/");
          if (pollinationsIndex !== -1) {
            // Удаляем ссылку и все после нее
            responseText = responseText.substring(0, pollinationsIndex).trim();
          }

          // Add assistant message to UI
          addMessageToUI("assistant", responseText)

          // Add to history
          messageHistory.push({ role: "assistant", content: responseText })

          // Scroll to bottom
          scrollToBottom()
        } else {
          // Show error
          showError(data.message || "Произошла ошибка при получении ответа")
        }
      })
      .catch((error) => {
        clearTimeout(requestTimeout)
        console.error("Error:", error)
        hideTypingIndicator()
        isWaitingForResponse = false

        if (error.name === "AbortError") {
          showError("Запрос был отменен из-за превышения времени ожидания")
        } else {
          showError("Произошла ошибка при отправке запроса")
        }
      })
  }
  
  function addMessageToUI(role, content, timestamp = new Date()) {
    // Format timestamp
    const formattedTime = formatTime(timestamp);
  
    // Create message element
    const messageEl = document.createElement("div");
    messageEl.className = `message ${role}`;
  
    // Проверяем, содержит ли сообщение блоки кода
    const codeBlockRegex = /```(\w+)?\s*([\s\S]*?)```/g;
    let lastIndex = 0;
    let match;
    let formattedContent = "";
  
    // Обрабатываем сообщение, выделяя блоки кода
    while ((match = codeBlockRegex.exec(content)) !== null) {
      // Добавляем текст до блока кода
      if (match.index > lastIndex) {
        formattedContent += formatText(content.substring(lastIndex, match.index));
      }
  
      // Обрабатываем блок кода
      const language = match[1] || "text";
      const code = match[2].trim();
      
      // Создаем элементы для блока кода
      const codeBlock = document.createElement("div");
      codeBlock.className = "code-block";
      
      const codeHeader = document.createElement("div");
      codeHeader.className = "code-header";
      codeHeader.innerHTML = `
        ${getLanguageIcon(language)}
        ${language ? `<span class="code-language">${language}</span>` : ''}
        <button class="copy-code-btn" onclick="copyCode(this)">
          <i class="fas fa-copy"></i>
        </button>
      `;
      
      const pre = document.createElement("pre");
      pre.className = `language-${language}`;
      
      const codeElement = document.createElement("code");
      codeElement.className = `language-${language}`;
      codeElement.textContent = code; // Используем textContent вместо innerHTML
      
      pre.appendChild(codeElement);
      codeBlock.appendChild(codeHeader);
      codeBlock.appendChild(pre);
      
      // Добавляем блок кода в сообщение
      messageEl.appendChild(document.createRange().createContextualFragment(formattedContent));
      messageEl.appendChild(codeBlock);
      formattedContent = "";
      
      lastIndex = match.index + match[0].length;
    }
  
    // Добавляем оставшийся текст после последнего блока кода
    if (lastIndex < content.length) {
      formattedContent += formatText(content.substring(lastIndex));
    }
    
    if (formattedContent) {
      messageEl.appendChild(document.createRange().createContextualFragment(formattedContent));
    }
  
    // Добавляем время
    const timeElement = document.createElement("div");
    timeElement.className = "message-time";
    timeElement.textContent = formattedTime;
    messageEl.appendChild(timeElement);
  
    // Add to chat
    chatMessages.appendChild(messageEl);
  
    // Инициализация подсветки синтаксиса
    if (typeof Prism !== 'undefined') {
      Prism.highlightAllUnder(messageEl);
    }
  
    // Scroll to bottom
    scrollToBottom();
  }
  function escapeHtml(text) {
      if (!text) return '';
      return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
  }
  function formatText(text) {
    return text
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/^###\s*(.+)$/gm, '<span style="font-family: \'Gotham Pro Bold\', sans-serif; font-weight: bold;">$1</span>')
      .replace(/`([^`]+)`/g, "<span class='inline-code'>$1</span>")
      .replace(/\[([^\]]+)\]\$\$([^\)]+)\$\$/g, '<a href="$2" target="_blank">$1</a>')
      .replace(/^\s*-\s+(.+)$/gm, "<li>$1</li>")
      .replace(/<li>(.+)<\/li>/g, "<ul><li>$1</li></ul>")
      .replace(/\n\n/g, "</p><p>")
      .replace(/\*\*([\s\S]*?)\*\*/g, '<span style="font-family: \'Gotham Pro Bold\', sans-serif; font-weight: bold;">$1</span>')
      .replace(/(https?:\/\/[^\s)]+)/g, '<a href="$1" target="_blank">$1</a>')
  }
  
  // Функция для получения иконки языка
  function getLanguageIcon(language) {
    const lowerLang = language.toLowerCase();
    
    const icons = {
      'python': '<i class="fab fa-python"></i>',
      'javascript': '<i class="fab fa-js"></i>',
      'js': '<i class="fab fa-js"></i>',
      'html': '<i class="fab fa-html5"></i>',
      'css': '<i class="fab fa-css3-alt"></i>',
      'java': '<i class="fab fa-java"></i>',
      'php': '<i class="fab fa-php"></i>',
      'c': '<i class="fas fa-code"></i>',
      'cpp': '<i class="fas fa-code"></i>',
      'csharp': '<i class="fas fa-code"></i>',
      'ruby': '<i class="fas fa-gem"></i>',
      'go': '<i class="fas fa-code"></i>',
      'rust': '<i class="fas fa-code"></i>',
      'typescript': '<i class="fab fa-js"></i>',
      'ts': '<i class="fab fa-js"></i>',
      'bash': '<i class="fas fa-terminal"></i>',
      'shell': '<i class="fas fa-terminal"></i>',
      'sql': '<i class="fas fa-database"></i>',
      'json': '<i class="fas fa-code"></i>',
      'xml': '<i class="fas fa-code"></i>',
      'markdown': '<i class="fas fa-markdown"></i>',
      'md': '<i class="fas fa-markdown"></i>',
      'text': '<i class="fas fa-file-alt"></i>'
    };
    
    return icons[lowerLang] || '<i class="fas fa-file-code"></i>';
  }
  
  // Функция для копирования кода
  function copyCode(button) {
    const codeBlock = button.closest('.code-block');
    const codeElement = codeBlock.querySelector('code');
    const textToCopy = codeElement.textContent;
    
    navigator.clipboard.writeText(textToCopy).then(() => {
      // Изменяем иконку на галочку на короткое время
      const icon = button.querySelector('i');
      icon.className = 'fas fa-check';
      setTimeout(() => {
        icon.className = 'fas fa-copy';
      }, 2000);
    }).catch(err => {
      console.error('Не удалось скопировать текст: ', err);
    });
  }
  
  // Делаем функцию copyCode глобальной
  window.copyCode = copyCode;

  function formatTime(date) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  }

  function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight
  }

  function showTypingIndicator() {
    const typingIndicator = document.createElement("div")
    typingIndicator.className = "typing-indicator"
    typingIndicator.id = "typingIndicator"
    typingIndicator.innerHTML = `
            <div class="typing-dot"></div>
            <div class="typing-dot"></div>
            <div class="typing-dot"></div>
        `
    chatMessages.appendChild(typingIndicator)
    scrollToBottom()
  }

  function hideTypingIndicator() {
    const typingIndicator = document.getElementById("typingIndicator")
    if (typingIndicator) {
      typingIndicator.remove()
    }
  }

  function showError(message) {
    const errorEl = document.createElement("div")
    errorEl.className = "message assistant"
    errorEl.innerHTML = `
            <p>❌ ${message}</p>
            <div class="message-time">${formatTime(new Date())}</div>
        `
    chatMessages.appendChild(errorEl)
    scrollToBottom()
  }

  function handleFileUpload(e) {
    const files = e.target.files
    if (!files.length) return

    // Process files
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      uploadedFiles.push(file)

      // Show file in UI
      const fileSize = formatFileSize(file.size)
      const fileAttachment = `
                <div class="file-attachment">
                    <i class="fas fa-file file-attachment-icon"></i>
                    <span class="file-attachment-name">${file.name}</span>
                    <span class="file-attachment-size">${fileSize}</span>
                </div>
            `

      // Add to input
      chatInput.value += `\n[Файл: ${file.name}]`
    }

    // Reset file input
    fileInput.value = ""
  }

  function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + " B"
    else if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB"
    else return (bytes / 1048576).toFixed(1) + " MB"
  }

  function loadChats() {
    // Fetch chats from API
    fetch("/chat/all")
      .then((response) => response.json())
      .then((data) => {
        if (data.success && data.chats && data.chats.length > 0) {
          // Clear list
          chatsList.innerHTML = ""

          // Add chats to list
          data.chats.forEach((chat) => {
            addChatToList(chat)
          })
        }
      })
      .catch((error) => {
        console.error("Error loading chats:", error)
      })
  }

  function addChatToList(chat) {
    const chatItem = document.createElement("div")
    chatItem.className = "chat-item"
    chatItem.dataset.id = chat.id

    if (currentChatId === chat.id) {
      chatItem.classList.add("active")
    }

    chatItem.innerHTML = `
            <h4 class="chat-item-title">${chat.title}</h4>
            <div class="chat-item-actions">
                <button class="chat-item-btn edit-btn" title="Переименовать">
                    <i class="fas fa-edit"></i>
                </button>
                <button class="chat-item-btn delete-btn" title="Удалить">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        `

    // Add click event
    chatItem.addEventListener("click", () => {
      loadChat(chat.id)
    })

    // Add edit event
    const editBtn = chatItem.querySelector(".edit-btn")
    editBtn.addEventListener("click", (e) => {
      e.stopPropagation()
      editChatTitle(chat.id, chat.title)
    })

    // Add delete event
    const deleteBtn = chatItem.querySelector(".delete-btn")
    deleteBtn.addEventListener("click", (e) => {
      e.stopPropagation()
      deleteChat(chat.id)
    })

    // Add to list
    chatsList.prepend(chatItem)
  }

  function createNewChat(initialMessage = null) {
    // Reset state
    currentChatId = null
    messageHistory = []
    chatMessages.innerHTML = ""
    chatTitle.textContent = "Новый чат"

    // Show empty state if no initial message
    if (!initialMessage) {
      emptyChat.style.display = "flex"
      closeSidebar()
      return
    }

    // Hide empty state
    emptyChat.style.display = "none"

    // Create chat in API
    fetch("/chat/new", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
    })
      .then((response) => response.json())
      .then((data) => {
        if (data.success) {
          // Set current chat
          currentChatId = data.chat_id

          // Add to list
          addChatToList({
            id: data.chat_id,
            title: "Новый чат",
          })

          // If initial message provided, send it
          if (typeof initialMessage === "string") {
            chatInput.value = initialMessage
            sendMessage()
          }

          // Close sidebar
          closeSidebar()
        }
      })
      .catch((error) => {
        console.error("Error creating chat:", error)
        showError("Не удалось создать новый чат")
      })
  }

  function loadChat(chatId) {
    // Set current chat
    currentChatId = chatId

    // Update active state in list
    const chatItems = document.querySelectorAll(".chat-item")
    chatItems.forEach((item) => {
      if (item.dataset.id === chatId.toString()) {
        item.classList.add("active")
      } else {
        item.classList.remove("active")
      }
    })

    // Fetch chat from API
    fetch(`/chat/${chatId}/messages`)
      .then((response) => response.json())
      .then((data) => {
        if (data.success) {
          // Clear messages
          chatMessages.innerHTML = ""
          messageHistory = []

          // Hide empty state
          emptyChat.style.display = "none"

          // Set title
          chatTitle.textContent = data.chat.title

          // Add messages
          if (data.messages && data.messages.length > 0) {
            data.messages.forEach((msg) => {
              // Add to UI
              addMessageToUI(msg.role, msg.content, new Date(msg.timestamp))

              // Add to history
              messageHistory.push({
                role: msg.role,
                content: msg.content,
              })
            })
          }

          // Close sidebar
          closeSidebar()
        }
      })
      .catch((error) => {
        console.error("Error loading chat:", error)
        showError("Не удалось загрузить чат")
      })
  }

  function editChatTitle(chatId, currentTitle) {
    chatTitleInput.value = currentTitle
    titleModal.classList.add("active")
    chatTitleInput.focus()

    // Set current chat if not already
    if (currentChatId !== chatId) {
      currentChatId = chatId
    }
  }

  function saveTitle() {
    const newTitle = chatTitleInput.value.trim()
    if (!newTitle || !currentChatId) {
      closeModal()
      return
    }

    // Update in API
    fetch(`/chat/${currentChatId}/rename`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: newTitle,
      }),
    })
      .then((response) => response.json())
      .then((data) => {
        if (data.success) {
          // Update title in UI
          chatTitle.textContent = newTitle

          // Update in list
          const chatItem = document.querySelector(`.chat-item[data-id="${currentChatId}"]`)
          if (chatItem) {
            const titleEl = chatItem.querySelector(".chat-item-title")
            if (titleEl) {
              titleEl.textContent = newTitle
            }
          }

          // Close modal
          closeModal()
        }
      })
      .catch((error) => {
        console.error("Error renaming chat:", error)
        showError("Не удалось переименовать чат")
        closeModal()
      })
  }

  function deleteChat(chatId) {
    if (!confirm("Вы уверены, что хотите удалить этот чат?")) {
      return
    }

    // Delete in API
    fetch(`/chat/${chatId}/delete`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
    })
      .then((response) => response.json())
      .then((data) => {
        if (data.success) {
          // Remove from list
          const chatItem = document.querySelector(`.chat-item[data-id="${chatId}"]`)
          if (chatItem) {
            chatItem.remove()
          }

          // If current chat, reset
          if (currentChatId === chatId) {
            createNewChat()
          }
        }
      })
      .catch((error) => {
        console.error("Error deleting chat:", error)
        showError("Не удалось удалить чат")
      })
  }

  function closeModal() {
    titleModal.classList.remove("active")
  }

  function closeSidebar() {
    chatsSidebar.classList.remove("active")
    sidebarOverlay.classList.remove("active")
  }
})
