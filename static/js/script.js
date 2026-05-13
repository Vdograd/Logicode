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

  // Функция для обрезки длинного текста с многоточием
  function truncateWithEllipsis(text, maxLength) {
    if (!text || text.length <= maxLength) return text
    return text.substring(0, maxLength) + "..."
  }

  // Обрезаем никнеймы при загрузке страницы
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
