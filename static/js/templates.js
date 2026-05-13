document.addEventListener("DOMContentLoaded", () => {
    // Модальное окно для создания шаблона
    const createTemplateBtn = document.getElementById("createTemplateBtn")
    const createTemplateModal = document.getElementById("createTemplateModal")
    const closeModalBtn = document.querySelector(".close-modal")
    const cancelBtn = document.querySelector(".btn-cancel")
    const createTemplateForm = document.getElementById("createTemplateForm")
  
    // Открытие модального окна
    createTemplateBtn.addEventListener("click", function (e) {
      createTemplateModal.classList.add("active")
      // Добавляем эффект ripple
      addRippleEffect(this, e)
    })
  
    // Закрытие модального окна
    function closeModal() {
      createTemplateModal.classList.remove("active")
    }
  
    closeModalBtn.addEventListener("click", closeModal)
    cancelBtn.addEventListener("click", closeModal)
  
    // Закрытие модального окна при клике вне его
    window.addEventListener("click", (event) => {
      if (event.target === createTemplateModal) {
        closeModal()
      }
    })
  
    // Обработка отправки форм
    createTemplateForm.addEventListener("submit", (event) => {
      event.preventDefault()
  
      const templateName = document.getElementById("templateName").value
      const templateLanguage = document.getElementById("templateLanguage").value
  
      if (!templateName || !templateLanguage) {
        alert("Пожалуйста, заполните все поля")
        return
      }
  
      // Отправляем данные на сервер
      fetch("/api/templates/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: templateName,
          language: templateLanguage,
        }),
      })
        .then((response) => response.json())
        .then((data) => {
          if (data.success) {
            // Перенаправляем на страницу редактора
            window.location.href = `/template/editor/${data.template_id}`
          } else {
            alert("Ошибка при создании шаблона: " + data.message)
          }
        })
        .catch((error) => {
          console.error("Ошибка:", error)
          alert("Произошла ошибка при создании шаблона")
        })
    })
  
    // Обработка клика по карточке шаблона
    const templateCards = document.querySelectorAll(".template-card")
    templateCards.forEach((card) => {
      card.addEventListener("click", function (e) {
        const templateId = this.getAttribute("data-id")
  
        // Добавляем эффект ripple на карточку
        addRippleEffect(this, e)
  
        // Небольшая задержка перед переходом для отображения эффекта
        setTimeout(() => {
          window.location.href = `/template/editor/${templateId}`
        }, 300)
      })
    })
  
    // Функция для добавления эффекта ripple
    function addRippleEffect(element, event) {
      const ripple = document.createElement("span")
      ripple.classList.add("ripple-effect")
  
      const rect = element.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
  
      ripple.style.width = ripple.style.height = Math.max(rect.width, rect.height) + "px"
      ripple.style.left = x - ripple.offsetWidth / 2 + "px"
      ripple.style.top = y - ripple.offsetHeight / 2 + "px"
  
      element.appendChild(ripple)
  
      setTimeout(() => {
        ripple.remove()
      }, 600)
    }
  })
  