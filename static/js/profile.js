document.addEventListener("DOMContentLoaded", () => {
  // User dropdown functionality
  const userButton = document.getElementById("userMenuButton")
  const userDropdown = document.getElementById("userDropdown")

  if (userButton && userDropdown) {
    userButton.addEventListener("click", function (e) {
      e.preventDefault()
      e.stopPropagation()
      userDropdown.classList.toggle("active")

      // Добавляем класс для стрелки, чтобы показать состояние
      const arrow = this.querySelector(".header__user-arrow")
      if (arrow) {
        if (userDropdown.classList.contains("active")) {
          arrow.style.transform = "rotate(180deg)"
        } else {
          arrow.style.transform = "rotate(0)"
        }
      }
    })

    // Close dropdown when clicking outside
    document.addEventListener("click", (e) => {
      if (!userDropdown.contains(e.target) && !userButton.contains(e.target)) {
        userDropdown.classList.remove("active")
        // Сбрасываем стрелку
        const arrow = userButton.querySelector(".header__user-arrow")
        if (arrow) {
          arrow.style.transform = "rotate(0)"
        }
      }
    })
  }

  // Mobile menu toggle
  const mobileMenuToggle = document.querySelector(".mobile-menu-toggle")
  const sidebar = document.querySelector(".sidebar")

  if (mobileMenuToggle && sidebar) {
    mobileMenuToggle.addEventListener("click", function () {
      sidebar.classList.toggle("active")

      // Change icon based on sidebar state
      const icon = this.querySelector("i")
      if (icon) {
        if (sidebar.classList.contains("active")) {
          icon.classList.remove("fa-bars")
          icon.classList.add("fa-times")
        } else {
          icon.classList.remove("fa-times")
          icon.classList.add("fa-bars")
        }
      }
    })
  }

  // Add ripple effect to buttons and cards (исключая кнопку пользователя)
  const buttons = document.querySelectorAll(".card, .sidebar__link, button:not(#userMenuButton)")

  buttons.forEach((button) => {
    button.addEventListener("click", (e) => {
      const x = e.clientX - e.target.getBoundingClientRect().left
      const y = e.clientY - e.target.getBoundingClientRect().top

      const ripple = document.createElement("span")
      ripple.classList.add("ripple-effect")

      ripple.style.width = ripple.style.height = Math.max(button.offsetWidth, button.offsetHeight) + "px"
      ripple.style.left = x - ripple.offsetWidth / 2 + "px"
      ripple.style.top = y - ripple.offsetHeight / 2 + "px"

      button.appendChild(ripple)

      setTimeout(() => {
        ripple.remove()
      }, 600)
    })
  })

  // Add hover effect to sidebar links
  const sidebarLinks = document.querySelectorAll(".sidebar__link")

  sidebarLinks.forEach((link) => {
    link.addEventListener("mouseenter", function () {
      const icon = this.querySelector("i")
      if (icon) {
        icon.classList.add("fa-beat")
      }
    })

    link.addEventListener("mouseleave", function () {
      const icon = this.querySelector("i")
      if (icon) {
        icon.classList.remove("fa-beat")
      }
    })
  })

  // Profile edit functionality
  const editProfileBtn = document.getElementById("editProfileBtn")
  const editProfileModal = document.getElementById("editProfileModal")
  const closeModal = document.querySelector(".close-modal")
  const cancelBtn = document.getElementById("cancelBtn")
  const profileForm = document.getElementById("profileForm")
  const avatarInput = document.getElementById("avatarInput")
  const avatarPreview = document.getElementById("avatarPreview")

  // Функция для форматирования времени в формате "часы минуты"
  function formatTimeOnSite(minutes) {
    const hours = Math.floor(minutes / 60)
    const mins = minutes % 60

    return `${hours}ч ${mins}м`
  }

  // Устанавливаем время из данных профиля
  const timeElement = document.getElementById("timeOnSite")
  if (timeElement) {
    const totalMinutes = Number.parseInt(timeElement.getAttribute("data-minutes") || "0")
    timeElement.textContent = formatTimeOnSite(totalMinutes)
  }

  // Изменим функцию открытия модального окна, чтобы использовать полный никнейм
  if (editProfileBtn && editProfileModal) {
    editProfileBtn.addEventListener("click", () => {
      // Заполняем форму текущими данными
      // Используем data-атрибут для получения полного никнейма
      const nicknameInput = document.getElementById("nicknameInput")
      const profileName = document.getElementById("profileName")
      const profileEmail = document.getElementById("profileEmail")
      const profilePosition = document.getElementById("profilePosition")
      const profileAbout = document.getElementById("profileAbout")
      const positionSelect = document.getElementById("positionSelect")
      const aboutInput = document.getElementById("aboutInput")

      if (nicknameInput && profileName) {
        nicknameInput.value = profileName.getAttribute("data-full-nickname") || profileName.textContent
      }

      if (document.getElementById("emailInput") && profileEmail) {
        document.getElementById("emailInput").value = profileEmail.textContent
      }

      if (positionSelect && profilePosition) {
        const position = profilePosition.textContent
        if (position !== "Должность не указана") {
          positionSelect.value = position
        }
      }

      if (aboutInput && profileAbout) {
        const aboutText = profileAbout.textContent
        if (aboutText !== "Информация о пользователе не указана") {
          aboutInput.value = aboutText
        }
      }

      // Показываем модальное окно
      editProfileModal.classList.add("active")
    })
  }

  // Закрытие модального окна
  function closeModalWindow() {
    if (editProfileModal) {
      editProfileModal.classList.remove("active")
    }
  }

  if (closeModal) {
    closeModal.addEventListener("click", closeModalWindow)
  }

  if (cancelBtn) {
    cancelBtn.addEventListener("click", closeModalWindow)
  }

  // Предпросмотр аватара
  if (avatarInput && avatarPreview) {
    avatarInput.addEventListener("change", function () {
      const file = this.files[0]
      if (file) {
        const reader = new FileReader()
        reader.onload = (e) => {
          avatarPreview.src = e.target.result
        }
        reader.readAsDataURL(file)
      }
    })
  }

  // Изменим обработку отправки формы, чтобы обновлять data-атрибуты
  if (profileForm) {
    profileForm.addEventListener("submit", (e) => {
      e.preventDefault()

      // Создаем объект FormData для отправки данных, включая файлы
      const formData = new FormData()

      // Получаем значения из формы
      const nickname = document.getElementById("nicknameInput").value.trim()
      const email = document.getElementById("emailInput").value.trim()
      const position = document.getElementById("positionSelect").value
      const about = document.getElementById("aboutInput").value // Не используем trim() чтобы сохранить переносы строк

      // Добавляем данные в FormData
      formData.append("nickname", nickname)
      formData.append("position", position)
      formData.append("about", about)

      // Добавляем файл аватара, если он был выбран
      if (avatarInput && avatarInput.files[0]) {
        formData.append("avatar", avatarInput.files[0])
      }

      // Отправляем данные на сервер
      fetch("/profile", {
        method: "POST",
        body: formData,
      })
        .then((response) => response.json())
        .then((data) => {
          if (data.success) {
            // Функция для обрезки длинного текста с многоточием
            function truncateWithEllipsis(text, maxLength) {
              if (text.length <= maxLength) return text
              return text.substring(0, maxLength) + "..."
            }

            // Создаем версии никнейма разной длины для разных мест
            const nicknameForHeader = truncateWithEllipsis(nickname, 15)
            const nicknameForDropdown = truncateWithEllipsis(nickname, 20)
            const nicknameForProfile = truncateWithEllipsis(nickname, 25)

            // Обновляем данные профиля и сохраняем полный никнейм в data-атрибуте
            const profileName = document.getElementById("profileName")
            const profileEmail = document.getElementById("profileEmail")
            const profilePosition = document.getElementById("profilePosition")
            const profileAbout = document.getElementById("profileAbout")
            const headerUserName = document.querySelector(".header__user-name")
            const dropdownName = document.querySelector(".user-dropdown__name")
            const dropdownEmail = document.querySelector(".user-dropdown__email")
            const profileAvatar = document.getElementById("profileAvatar")
            const headerAvatar = document.querySelector(".header__user-avatar img")
            const dropdownAvatar = document.querySelector(".user-dropdown__avatar")

            if (profileName) {
              profileName.textContent = nicknameForProfile
              profileName.setAttribute("data-full-nickname", nickname)
            }

            if (profileEmail) {
              profileEmail.textContent = email
            }

            if (headerUserName) {
              headerUserName.textContent = nicknameForHeader
              headerUserName.setAttribute("data-full-nickname", nickname)
            }

            if (dropdownName) {
              dropdownName.textContent = nicknameForDropdown
              dropdownName.setAttribute("data-full-nickname", nickname)
            }

            if (dropdownEmail) {
              dropdownEmail.textContent = email
            }

            if (profilePosition) {
              profilePosition.textContent = position || "Должность не указана"
            }

            if (profileAbout) {
              profileAbout.textContent = about || "Информация о пользователе не указана"
            }

            // Обновляем аватар, если был выбран новый
            if (avatarInput && avatarInput.files[0] && avatarPreview) {
              const avatarSrc = avatarPreview.src
              if (profileAvatar) profileAvatar.src = avatarSrc
              if (headerAvatar) headerAvatar.src = avatarSrc
              if (dropdownAvatar) dropdownAvatar.src = avatarSrc
            }

            // Закрываем модальное окно
            closeModalWindow()

            // Показываем уведомление об успешном сохранении
            showNotification("Профиль успешно обновлен!")
          } else {
            showNotification("Ошибка при обновлении профиля!", "error")
          }
        })
        .catch((error) => {
          console.error("Error:", error)
          showNotification("Произошла ошибка при отправке данных!", "error")
        })
    })
  }

  // Функция для отображения уведомления
  function showNotification(message, type = "success") {
    // Создаем элемент уведомления
    const notification = document.createElement("div")
    notification.className = "notification"

    const iconClass = type === "success" ? "fa-check-circle" : "fa-exclamation-circle"
    const bgColor = type === "success" ? "var(--accent-color)" : "#d9534f"

    notification.innerHTML = `
            <div class="notification__content">
                <i class="fas ${iconClass}"></i>
                <span>${message}</span>
            </div>
        `

    // Добавляем стили для уведомления
    notification.style.position = "fixed"
    notification.style.bottom = "20px"
    notification.style.right = "20px"
    notification.style.backgroundColor = bgColor
    notification.style.color = "var(--text-primary)"
    notification.style.padding = "15px 20px"
    notification.style.borderRadius = "var(--border-radius)"
    notification.style.boxShadow = "var(--shadow)"
    notification.style.display = "flex"
    notification.style.alignItems = "center"
    notification.style.gap = "10px"
    notification.style.zIndex = "2000"
    notification.style.animation = "fadeIn 0.3s ease-out"
    notification.style.fontFamily = "'Gotham Pro Bold', Arial, sans-serif"

    // Добавляем уведомление на страницу
    document.body.appendChild(notification)

    // Удаляем уведомление через 3 секунды
    setTimeout(() => {
      notification.style.animation = "fadeOut 0.3s ease-out"
      notification.addEventListener("animationend", () => {
        document.body.removeChild(notification)
      })
    }, 3000)
  }

  // Добавляем стиль для анимации исчезновения
  const style = document.createElement("style")
  style.textContent = `
        @keyframes fadeOut {
            from { opacity: 1; transform: translateY(0); }
            to { opacity: 0; transform: translateY(20px); }
        }
    `
  document.head.appendChild(style)

  // Функция для обрезки длинного текста с многоточием
  function truncateWithEllipsis(text, maxLength) {
    if (!text || text.length <= maxLength) return text
    return text.substring(0, maxLength) + "..."
  }

  // Обрезаем никнеймы при загрузке страницы
  const profileName = document.getElementById("profileName")
  if (profileName) {
    const fullNickname = profileName.getAttribute("data-full-nickname") || profileName.textContent
    profileName.textContent = truncateWithEllipsis(fullNickname, 25)
  }

  const headerUserName = document.querySelector(".header__user-name")
  if (headerUserName) {
    const fullNickname = headerUserName.getAttribute("data-full-nickname") || headerUserName.textContent
    headerUserName.textContent = truncateWithEllipsis(fullNickname, 15)
  }

  const dropdownName = document.querySelector(".user-dropdown__name")
  if (dropdownName) {
    const fullNickname = dropdownName.getAttribute("data-full-nickname") || dropdownName.textContent
    dropdownName.textContent = truncateWithEllipsis(fullNickname, 20)
  }
})
