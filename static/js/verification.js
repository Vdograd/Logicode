document.addEventListener('DOMContentLoaded', function() {
    // Инициализация полей ввода кода
    const inputs = document.querySelectorAll('.verification-code-input');
    const form = document.getElementById('verification-form');
    const submitBtn = document.getElementById('submit-btn');
    const notification = document.getElementById('notification');
    
    // Автоматический переход между полями
    inputs.forEach((input, index) => {
        // Обработка ввода цифр
        input.addEventListener('input', function(e) {
            // Разрешаем только цифры
            const value = e.target.value;
            if (!/^\d*$/.test(value)) {
                e.target.value = '';
                return;
            }
            
            // Если введена цифра, переходим к следующему полю
            if (value.length === 1 && index < inputs.length - 1) {
                inputs[index + 1].focus();
            }
            
            // Проверяем, заполнены ли все поля
            checkCompletion();
        });
        
        // Обработка клавиш Backspace и Delete
        input.addEventListener('keydown', function(e) {
            if (e.key === 'Backspace' || e.key === 'Delete') {
                if (e.target.value === '' && index > 0) {
                    // Если поле пустое и нажат Backspace, переходим к предыдущему полю
                    setTimeout(() => {
                        inputs[index - 1].focus();
                        inputs[index - 1].select();
                    }, 10);
                }
            } else if (e.key === 'ArrowLeft' && index > 0) {
                // Стрелка влево - переход к предыдущему полю
                inputs[index - 1].focus();
                setTimeout(() => inputs[index - 1].select(), 10);
            } else if (e.key === 'ArrowRight' && index < inputs.length - 1) {
                // Стрелка вправо - переход к следующему полю
                inputs[index + 1].focus();
                setTimeout(() => inputs[index + 1].select(), 10);
            }
        });
        
        // Выделение всего текста при фокусе
        input.addEventListener('focus', function() {
            this.select();
        });
        
        // Обработка вставки из буфера обмена
        input.addEventListener('paste', function(e) {
            e.preventDefault();
            const pasteData = e.clipboardData.getData('text').trim();
            
            // Если вставляемый текст содержит только цифры и его длина подходит
            if (/^\d+$/.test(pasteData) && pasteData.length <= inputs.length) {
                // Распределяем цифры по полям
                for (let i = 0; i < pasteData.length; i++) {
                    if (index + i < inputs.length) {
                        inputs[index + i].value = pasteData[i];
                    }
                }
                
                // Устанавливаем фокус на следующее пустое поле или на последнее
                const nextIndex = Math.min(index + pasteData.length, inputs.length - 1);
                inputs[nextIndex].focus();
                
                // Проверяем заполнение
                checkCompletion();
            }
        });
    });
    
    // Проверка заполнения всех полей
    function checkCompletion() {
        const allFilled = Array.from(inputs).every(input => input.value.length === 1);
        
        // Активируем/деактивируем кнопку подтверждения
        submitBtn.disabled = !allFilled;
        
        if (allFilled) {
            // Анимация успешного заполнения
            inputs.forEach(input => {
                input.classList.add('success-animation');
                setTimeout(() => {
                    input.classList.remove('success-animation');
                }, 600);
            });
        }
    }
    
    // Таймер для повторной отправки кода
    let timeLeft = 90; // 1:30 в секундах
    const timerElement = document.getElementById('timer');
    const resendLink = document.getElementById('resend-link');
    let timerInterval;
    
    function updateTimer() {
        const minutes = Math.floor(timeLeft / 60);
        const seconds = timeLeft % 60;
        
        // Форматируем время как MM:SS
        timerElement.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        
        if (timeLeft <= 0) {
            // Показываем ссылку для повторной отправки
            timerElement.style.display = 'none';
            resendLink.style.display = 'block';
            clearInterval(timerInterval);
        } else {
            timeLeft--;
        }
    }
    
    // Запускаем таймер
    timerInterval = setInterval(updateTimer, 1000);
    updateTimer();
    
    // Функция для показа уведомления
    function showNotification() {
        notification.classList.add('show');
        
        // Скрываем уведомление через 5 секунд
        setTimeout(() => {
            notification.classList.remove('show');
        }, 5000);
    }
    
    // Обработчик для повторной отправки кода
    document.getElementById('resend-code').addEventListener('click', function(e) {
        e.preventDefault();
        
        // Отправляем запрос на сервер для повторной отправки кода
        fetch('/resend-verification', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                email: document.getElementById('user-email').value
            })
        })
        .then(response => response.json())
        .then(data => {
            if (data.success) {
                // Сбрасываем таймер
                timeLeft = 90;
                timerElement.style.display = 'inline';
                resendLink.style.display = 'none';
                
                // Запускаем таймер заново
                clearInterval(timerInterval);
                timerInterval = setInterval(updateTimer, 1000);
                updateTimer();
                
                // Показываем уведомление
                showNotification();
            } else {
                alert('Ошибка при отправке кода: ' + data.message);
            }
        })
        .catch(error => {
            console.error('Ошибка:', error);
            alert('Произошла ошибка при отправке запроса');
        });
    });
});