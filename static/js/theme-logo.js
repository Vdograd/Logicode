/**
 * Функция для изменения логотипа при смене темы
 * Файл: static/js/theme-logo.js
 */
document.addEventListener("DOMContentLoaded", () => {
    // Функция для изменения логотипа в зависимости от темы
    function updateLogo(theme) {
      const logoImg = document.querySelector(".sidebar__logo-img");
      if (logoImg) {
        // Получаем базовый путь к статическим файлам
        const staticPath = logoImg.src.split('/imgs/')[0];
        // Устанавливаем новый путь к логотипу в зависимости от темы
        logoImg.src = `${staticPath}/imgs/logo_${theme}.svg`;
      }
    }
  
    // Обработчик только для кнопок предпросмотра темы
    const themePreviewButtons = document.querySelectorAll(".theme-preview-btn");
    if (themePreviewButtons.length > 0) {
      themePreviewButtons.forEach(button => {
        button.addEventListener("click", function() {
          const themeKey = this.getAttribute("data-theme");
          updateLogo(themeKey);
        });
      });
    }
  
    // Обработчик для формы сохранения темы
    const themeForm = document.querySelector(".theme-form");
    if (themeForm) {
      themeForm.addEventListener("submit", function() {
        const selectedTheme = document.querySelector('input[name="theme"]:checked').value;
        // Сохраняем выбранную тему в localStorage для других страниц
        localStorage.setItem("selectedTheme", selectedTheme);
        // Логотип обновится автоматически после перезагрузки страницы
      });
    }
  
    // При загрузке страницы определяем текущую тему и устанавливаем соответствующий логотип
    const currentTheme = document.getElementById("theme-stylesheet");
    if (currentTheme) {
      // Получаем текущую тему из href стилевого файла
      const themePath = currentTheme.getAttribute("href");
      const themeMatch = themePath.match(/themes\/([a-z]+)\.css/);
      
      if (themeMatch && themeMatch[1]) {
        // Обновляем логотип в соответствии с текущей темой
        updateLogo(themeMatch[1]);
      }
    }
  });