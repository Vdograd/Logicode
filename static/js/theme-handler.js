// Устанавливаем атрибут data-theme для body в соответствии с текущей темой
document.addEventListener("DOMContentLoaded", function() {
    // Получаем текущую тему из элемента link с id="theme-stylesheet"
    const themeStylesheet = document.getElementById("theme-stylesheet");
    if (themeStylesheet) {
      const themePath = themeStylesheet.getAttribute("href");
      let currentTheme = "dark"; // По умолчанию
      
      // Извлекаем название темы из пути к файлу стилей
      if (themePath) {
        const themeMatch = themePath.match(/themes\/([^\/]+)\.css/);
        if (themeMatch && themeMatch[1]) {
          currentTheme = themeMatch[1];
        }
      }
      
      // Устанавливаем атрибут data-theme для body
      document.body.setAttribute("data-theme", currentTheme);
    }
  });