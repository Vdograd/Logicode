from flask import Flask, render_template, request, redirect, url_for, session, flash, jsonify
import os
import sqlite3
import hashlib
from werkzeug.utils import secure_filename
import datetime
import json
import g4f
from chat_routes import chat_bp
from templates_routes import templates_bp, get_language_icon
# Регистрируем Blueprint для чата

app = Flask(__name__)
app.secret_key = "KEY"
app.register_blueprint(chat_bp)
app.register_blueprint(templates_bp)
# Путь для загрузки аватаров
UPLOAD_FOLDER = 'static/uploads/avatars'
if not os.path.exists(UPLOAD_FOLDER):
    os.makedirs(UPLOAD_FOLDER)
app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif', 'svg'}

# Доступные темы
AVAILABLE_THEMES = {
    'red': 'Красная',
    'dark': 'Темная',
    'light': 'Светлая',
    'green': 'Зеленая',
    'blue': 'Синяя'
}

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

def get_user_profile(email):
    connection = sqlite3.connect('logicode.db')
    connection.row_factory = sqlite3.Row
    cursor = connection.cursor()
    
    cursor.execute("SELECT id, nickname FROM users WHERE email = ?", (email,))
    user = cursor.fetchone()
    
    if not user:
        connection.close()
        return None
    
    user_id = user['id']
    nickname = user['nickname']
    
    cursor.execute("SELECT * FROM profiles WHERE user_id = ?", (user_id,))
    profile = cursor.fetchone()
    
    if not profile:
        cursor.execute("INSERT INTO profiles (user_id) VALUES (?)", (user_id,))
        connection.commit()
        cursor.execute("SELECT * FROM profiles WHERE user_id = ?", (user_id,))
        profile = cursor.fetchone()
    
    cursor.execute("SELECT COUNT(*) as project_count FROM projects WHERE user_id = ?", (user_id,))
    project_count = cursor.fetchone()['project_count']
    
    cursor.execute("SELECT last_visit FROM profiles WHERE user_id = ?", (user_id,))
    last_visit = cursor.fetchone()['last_visit'] if profile and 'last_visit' in profile.keys() else None
    
    cursor.execute("SELECT theme FROM user_settings WHERE user_id = ?", (user_id,))
    theme_row = cursor.fetchone()
    theme = theme_row['theme'] if theme_row else 'dark'  # По умолчанию темная тема
    
    connection.close()
    
    profile_data = {
        'nickname': nickname,
        'full_nickname': nickname,
        'email': email,
        'position': profile['position'] if profile['position'] else 'Должность не указана',
        'about': profile['about'] if profile['about'] else 'Информация о пользователе не указана',
        'avatar_path': profile['avatar_path'] if profile['avatar_path'] else 'imgs/logo_men.svg',
        'time_on_site': profile['time_on_site'],
        'project_count': project_count,
        'last_visit': last_visit,
        'theme': theme,
        'available_themes': AVAILABLE_THEMES
    }
    
    return profile_data

def update_user_time(email):
    connection = sqlite3.connect('logicode.db')
    cursor = connection.cursor()
    
    cursor.execute("SELECT id FROM users WHERE email = ?", (email,))
    user_id = cursor.fetchone()[0]
    
    current_time = datetime.datetime.now()
    
    cursor.execute("SELECT last_visit FROM profiles WHERE user_id = ?", (user_id,))
    last_visit_row = cursor.fetchone()
    last_visit = None
    
    if last_visit_row and last_visit_row[0]:
        try:
            last_visit = datetime.datetime.fromisoformat(last_visit_row[0])
        except (ValueError, TypeError):
            last_visit = None
    
    if last_visit is None or (current_time - last_visit).total_seconds() > 300:
        cursor.execute("UPDATE profiles SET time_on_site = time_on_site + 1, last_visit = ? WHERE user_id = ?", 
                      (current_time.isoformat(), user_id))
        connection.commit()
    else:
        cursor.execute("UPDATE profiles SET last_visit = ? WHERE user_id = ?", (current_time.isoformat(), user_id))
        connection.commit()
    
    connection.close()

# Инициализация базы данных
def init_db():
    connection = sqlite3.connect('logicode.db')
    cursor = connection.cursor()
    
    # Таблица пользователей
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nickname TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL
    )
    ''')
    
    # Таблица профилей пользователей с полем last_visit
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS profiles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        position TEXT,
        about TEXT,
        avatar_path TEXT,
        time_on_site INTEGER DEFAULT 0,
        last_visit TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    )
    ''')
    
    cursor.execute("PRAGMA table_info(profiles)")
    columns = cursor.fetchall()
    column_names = [column[1] for column in columns]
    
    if 'last_visit' not in column_names:
        cursor.execute("ALTER TABLE profiles ADD COLUMN last_visit TIMESTAMP")
    
    # Таблица проектов пользователей
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    )
    ''')
    
    # Таблица настроек пользователей
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS user_settings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL UNIQUE,
        theme TEXT DEFAULT 'dark',
        language TEXT DEFAULT 'ru',
        notifications_enabled BOOLEAN DEFAULT 1,
        FOREIGN KEY (user_id) REFERENCES users(id)
    )
    ''')
    
    # Таблица для хранения чатов
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS chats (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    )
    ''')
    
    # Таблица для хранения сообщений
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        chat_id INTEGER NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (chat_id) REFERENCES chats(id)
    )
    ''')
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS templates (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        language TEXT NOT NULL,
        content TEXT,
        file_path TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    )
    ''')
    
    connection.commit()
    connection.close()

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/profile', methods=['GET', 'POST'])
def profile():
    if 'email' not in session and "verifi" not in session:
        return redirect(url_for('auth'))
    
    if request.method == 'POST':
        nickname = request.form.get('nickname')
        position = request.form.get('position')
        about = request.form.get('about')
        
        connection = sqlite3.connect('logicode.db')
        cursor = connection.cursor()
        
        cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
        user_id = cursor.fetchone()[0]
        
        cursor.execute("UPDATE users SET nickname = ? WHERE id = ?", (nickname, user_id))
        
        cursor.execute("SELECT id FROM profiles WHERE user_id = ?", (user_id,))
        profile_exists = cursor.fetchone()
        
        avatar_path = None
        if 'avatar' in request.files:
            avatar_file = request.files['avatar']
            if avatar_file and avatar_file.filename and allowed_file(avatar_file.filename):
                filename = secure_filename(f"user_{user_id}_{avatar_file.filename}")
                filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
                avatar_file.save(filepath)
                avatar_path = f"uploads/avatars/{filename}"
        
        if profile_exists:
            if avatar_path:
                cursor.execute("""
                    UPDATE profiles 
                    SET position = ?, about = ?, avatar_path = ? 
                    WHERE user_id = ?
                """, (position, about, avatar_path, user_id))
            else:
                cursor.execute("""
                    UPDATE profiles 
                    SET position = ?, about = ? 
                    WHERE user_id = ?
                """, (position, about, user_id))
        else:
            if avatar_path:
                cursor.execute("""
                    INSERT INTO profiles (user_id, position, about, avatar_path) 
                    VALUES (?, ?, ?, ?)
                """, (user_id, position, about, avatar_path))
            else:
                cursor.execute("""
                    INSERT INTO profiles (user_id, position, about) 
                    VALUES (?, ?, ?)
                """, (user_id, position, about))
        
        connection.commit()
        connection.close()
        
        session['nickname'] = nickname
        
        return jsonify({'success': True, 'message': 'Профиль успешно обновлен'})
    
    update_user_time(session['email'])
    
    profile_data = get_user_profile(session['email'])
    
    return render_template('profile.html', **profile_data)

@app.route('/api/update-profile', methods=['POST'])
def update_profile():
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    data = request.json
    nickname = data.get('nickname')
    position = data.get('position')
    about = data.get('about')
    
    connection = sqlite3.connect('logicode.db')
    cursor = connection.cursor()
    
    cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
    user_id = cursor.fetchone()[0]
    
    cursor.execute("UPDATE users SET nickname = ? WHERE id = ?", (nickname, user_id))
    
    cursor.execute("SELECT id FROM profiles WHERE user_id = ?", (user_id,))
    profile_exists = cursor.fetchone()
    
    if profile_exists:
        cursor.execute("""
            UPDATE profiles 
            SET position = ?, about = ? 
            WHERE user_id = ?
        """, (position, about, user_id))
    else:
        cursor.execute("""
            INSERT INTO profiles (user_id, position, about) 
            VALUES (?, ?, ?)
        """, (user_id, position, about))
    
    connection.commit()
    connection.close()
    
    # Обновляем данные сессии
    session['nickname'] = nickname
    
    return jsonify({'success': True, 'message': 'Профиль успешно обновлен'})

@app.route('/auth', methods=['GET', 'POST'])
def auth():
    if 'nickname' in session and 'verifi' in session:
        return redirect(url_for('home'))
    
    error = None
    
    if request.method == 'POST':
        if 'login' in request.form:
            email = request.form.get('email')
            password = request.form.get('password')
            
            if not email or not password:
                error = "Пожалуйста, заполните все поля"
                return render_template('auth.html', error=error)
                
            hashed_password = hashlib.sha256(password.encode('utf-8')).hexdigest()
            
            connection = sqlite3.connect('logicode.db')
            cursor = connection.cursor()
            
            cursor.execute("SELECT nickname, password FROM users WHERE email = ?", (email,))
            user = cursor.fetchone()
            connection.close()
            
            if user:
                nickname, stored_password = user
                if hashed_password == stored_password:
                    session['nickname'] = nickname
                    session['email'] = email
                    session["verifi"] = "verifi"
                    return redirect(url_for('home'))
                else:
                    error = 'Неверный пароль!'
            else:
                error = 'Пользователь не найден!'
                
        elif 'register' in request.form:
            nickname = request.form.get('nickname')
            email = request.form.get('email')
            password = request.form.get('password')
            password_rew = request.form.get('password_rew')
            
            if not nickname or not email or not password:
                error = "Пожалуйста, заполните все поля"
                return render_template('auth.html', error=error)
                
            hashed_password = hashlib.sha256(password.encode('utf-8')).hexdigest()
            hashed_password_rew = hashlib.sha256(password_rew.encode('utf-8')).hexdigest()
            if hashed_password != hashed_password_rew:
                error = "Повтор пароля неверный"
                return render_template('auth.html', error=error)
            connection = sqlite3.connect('logicode.db')
            cursor = connection.cursor()
            
            cursor.execute("SELECT * FROM users WHERE email = ?", (email,))
            existing_user = cursor.fetchone()
            
            if existing_user:
                connection.close()
                error = "Этот email уже занят!"
            else:
                try:

                    import random
                    import smtplib
                    from email.mime.multipart import MIMEMultipart
                    from email.mime.text import MIMEText
                    
                    fromaddr = "example@mail.ru"
                    mypass = "PASS"

                    msg = MIMEMultipart()
                    msg['From'] = fromaddr
                    msg['To'] = email
                    msg['Subject'] = "Код подтвержения Logicode"

                    code = str(random.randint(100000, 999999))
                    tx = f"Ваш код подтверждения: {code}\n\nЕсли вам пришло это письмо по ошибке, проигнорируйте его."
                    msg.attach(MIMEText(tx, 'plain'))
                    server = smtplib.SMTP_SSL('smtp.mail.ru', 465)

                    server.login(fromaddr, mypass)
                    text = msg.as_string()
                    server.sendmail(fromaddr, email, text)
                    server.quit()

                    session['password'] = hashed_password
                    session['code'] = code
                    session['email'] = email
                    session['nickname'] = nickname

                    return redirect(url_for('verification'))
                except sqlite3.Error as e:
                    connection.rollback()
                    connection.close()
                    error = f"Ошибка базы данных: {e}"



    return render_template('auth.html', error=error)

@app.route('/logout')
def logout():
    session.clear()
    return redirect(url_for('index'))

@app.route('/home')
def home():
    if 'nickname' in session and 'verifi' in session:
        update_user_time(session['email'])
        
        profile_data = get_user_profile(session['email'])
        return render_template('home.html', **profile_data)
    else:
        return redirect(url_for('auth'))
@app.route('/settings')
def settings():
    if 'nickname' in session and 'verifi' in session:
        update_user_time(session['email'])
        
        profile_data = get_user_profile(session['email'])
        return render_template('settings.html', **profile_data)
    else:
        return redirect(url_for('auth'))
    
@app.route('/verification', methods=['GET', 'POST'])
def verification():
    if "email" not in session or "code" not in session:
        return redirect(url_for('auth'))

    if "verifi" in session:
        return redirect(url_for('home'))
    
    error = None

    if request.method == 'POST':
        try:
            code1 = request.form.get('code1', '')
            code2 = request.form.get('code2', '')
            code3 = request.form.get('code3', '')
            code4 = request.form.get('code4', '')
            code5 = request.form.get('code5', '')
            code6 = request.form.get('code6', '')

            entered_code = code1 + code2 + code3 + code4 + code5 + code6

            if entered_code == session.get("code"):
                connection = sqlite3.connect('logicode.db')
                cursor = connection.cursor()
                try:
                    cursor.execute("INSERT INTO users (nickname, email, password) VALUES (?, ?, ?)", 
                                  (session["nickname"], session["email"], session["password"]))
                    connection.commit()

                    cursor.execute("SELECT id FROM users WHERE email = ?", (session["email"],))
                    user_id = cursor.fetchone()[0]

                    cursor.execute("INSERT INTO profiles (user_id) VALUES (?)", (user_id,))
                    cursor.execute("INSERT INTO user_settings (user_id, theme) VALUES (?, 'dark')", (user_id,))
                    connection.commit()

                    session['nickname'] = session["nickname"]
                    session['email'] = session["email"]
                    session["verifi"] = "verifi"
                    session.pop('password', None)
                    session.pop('code', None)
                    session.permanent = True

                    return redirect(url_for('home'))
                except Exception as e:
                    connection.rollback()
                    app.logger.error(f"Ошибка при создании пользователя: {str(e)}")
                    error = f"Ошибка при создании пользователя: {str(e)}"
                finally:
                    connection.close()
            else:
                error = "Неверный код подтверждения"
        except Exception as e:
            app.logger.error(f"Ошибка при верификации: {str(e)}")
            error = f"Ошибка при верификации: {str(e)}"
    
    return render_template('verification.html', error=error)

@app.route('/chatgpt')
def chatgpt():
    if 'nickname' in session and "verifi" in session:
        update_user_time(session['email'])
        
        profile_data = get_user_profile(session['email'])
        return render_template('chatgpt.html', **profile_data)
    else:
        return redirect(url_for('auth'))

@app.route('/api/chat', methods=['POST'])
def api_chat():
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    try:
        data = request.json
        if not data:
            return jsonify({'success': False, 'message': 'Отсутствуют данные запроса'}), 400
        
        user_message = data.get('message')
        chat_id = data.get('chat_id')
        
        if not user_message:
            return jsonify({'success': False, 'message': 'Сообщение не может быть пустым'}), 400
        
        app.logger.info(f"Получен запрос: message={user_message}, chat_id={chat_id}")
        
        messages = [
            {"role": "system", "content": "Вы - полезный ассистент."},
            {"role": "user", "content": user_message}
        ]
        
        history = data.get('history', [])
        if history and isinstance(history, list):
            history = history[-10:]
            for msg in history:
                if msg.get('role') in ['user', 'assistant'] and msg.get('content'):
                    messages.append(msg)
        
        app.logger.info(f"Отправляем запрос к g4f с сообщениями: {messages}")
        
        max_retries = 10
        for attempt in range(max_retries):
            try:
                response = g4f.ChatCompletion.create(
                    model="gpt-4o",
                    messages=messages,
                    timeout=120
                )
                import shutil
                if os.path.exists('har_and_cookies'):
                    shutil.rmtree('har_and_cookies')
                
                if not response or not isinstance(response, str):
                    app.logger.error(f"Получен некорректный ответ от API: {response}")
                    return jsonify({
                        'success': False, 
                        'message': 'Получен некорректный ответ от API'
                    }), 500
                
                app.logger.info(f"Получен ответ от g4f: {response[:100]}...")
                import shutil
                if os.path.exists('har_and_cookies'):
                    shutil.rmtree('har_and_cookies')
                break
            
            except Exception as g4f_error:
                app.logger.error(f"Ошибка при вызове g4f (попытка {attempt + 1}): {str(g4f_error)}")
                import shutil
                if os.path.exists('har_and_cookies'):
                    shutil.rmtree('har_and_cookies')
                import time
                if attempt < max_retries - 1:
                    time.sleep(1)
                else:
                    return jsonify({
                        'success': False, 
                        'message': f'Ошибка при получении ответа от модели: {str(g4f_error)}'
                    }), 500
        
        if chat_id:
            try:
                connection = sqlite3.connect('logicode.db')
                cursor = connection.cursor()
                
                cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
                user_id_result = cursor.fetchone()
                
                if user_id_result:
                    user_id = user_id_result[0]
                    
                    cursor.execute("SELECT id FROM chats WHERE id = ? AND user_id = ?", (chat_id, user_id))
                    chat = cursor.fetchone()
                    
                    if not chat:
                        current_time = datetime.datetime.now().isoformat()
                        cursor.execute("""
                            INSERT INTO chats (id, user_id, title, created_at, updated_at) 
                            VALUES (?, ?, ?, ?, ?)
                        """, (chat_id, user_id, "Новый чат", current_time, current_time))
                    
                    current_time = datetime.datetime.now().isoformat()
                    
                    cursor.execute("""
                        INSERT INTO messages (chat_id, role, content, timestamp) 
                        VALUES (?, ?, ?, ?)
                    """, (chat_id, 'user', user_message, current_time))
                    
                    cursor.execute("""
                        INSERT INTO messages (chat_id, role, content, timestamp) 
                        VALUES (?, ?, ?, ?)
                    """, (chat_id, 'assistant', response, datetime.datetime.now().isoformat()))
                    
                    cursor.execute("""
                        UPDATE chats 
                        SET updated_at = ? 
                        WHERE id = ?
                    """, (current_time, chat_id))
                    
                    cursor.execute("SELECT COUNT(*) as msg_count FROM messages WHERE chat_id = ?", (chat_id,))
                    msg_count = cursor.fetchone()[0]
                    
                    if msg_count <= 2:
                        new_title = user_message[:30] + "..." if len(user_message) > 30 else user_message
                        cursor.execute("UPDATE chats SET title = ? WHERE id = ?", (new_title, chat_id))
                    
                    connection.commit()
                
                connection.close()
            except Exception as db_error:
                app.logger.error(f"Ошибка при сохранении в БД: {str(db_error)}")
        
        return jsonify({
            'success': True,
            'response': response
        })
    
    except Exception as e:
        import traceback
        error_details = traceback.format_exc()
        app.logger.error(f"Общая ошибка при обработке запроса: {str(e)}\n{error_details}")
        return jsonify({
            'success': False,
            'message': f'Ошибка при обработке запроса: {str(e)}'
        }), 500

@app.route('/theme', methods=['GET', 'POST'])
def theme():
    if 'email' not in session:
        return redirect(url_for('auth'))
    
    update_user_time(session['email'])
    
    connection = sqlite3.connect('logicode.db')
    cursor = connection.cursor()
    

    cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
    user_id = cursor.fetchone()[0]
    
    if request.method == 'POST':

        selected_theme = request.form.get('theme')

        if selected_theme in AVAILABLE_THEMES:
            cursor.execute("SELECT id FROM user_settings WHERE user_id = ?", (user_id,))
            settings_exists = cursor.fetchone()
            
            if settings_exists:
                cursor.execute("UPDATE user_settings SET theme = ? WHERE user_id = ?", (selected_theme, user_id))
            else:
                cursor.execute("INSERT INTO user_settings (user_id, theme) VALUES (?, ?)", (user_id, selected_theme))
            
            connection.commit()
            flash('Тема успешно изменена!', 'success')
    
    connection.close()
    
    profile_data = get_user_profile(session['email'])
    
    return render_template('theme.html', **profile_data)
@app.route('/resend-verification', methods=['POST'])
def resend_verification():
    if "email" not in session:
        return jsonify({'success': False, 'message': 'Сессия истекла'}), 401
    
    try:
        data = request.json
        email = data.get('email') or session.get('email')
        
        if not email:
            return jsonify({'success': False, 'message': 'Email не указан'}), 400

        import random
        import smtplib
        from email.mime.multipart import MIMEMultipart
        from email.mime.text import MIMEText
        
        fromaddr = "example@mail.ru"
        mypass = "PASS"

        msg = MIMEMultipart()
        msg['From'] = fromaddr
        msg['To'] = email
        msg['Subject'] = "Код подтвержения Logicode"

        code = str(random.randint(100000, 999999))
        tx = f"Ваш код подтверждения: {code}\n\nЕсли вам пришло это письмо по ошибке, проигнорируйте его."
        msg.attach(MIMEText(tx, 'plain'))
        server = smtplib.SMTP_SSL('smtp.mail.ru', 465)

        server.login(fromaddr, mypass)
        text = msg.as_string()
        server.sendmail(fromaddr, email, text)
        server.quit()
        print(tx)
        
        session['code'] = code
        
        return jsonify({'success': True, 'message': 'Код успешно отправлен'})
    
    except Exception as e:
        app.logger.error(f"Ошибка при повторной отправке кода: {str(e)}")
        return jsonify({'success': False, 'message': f'Ошибка: {str(e)}'}), 500


@app.route('/api/check-password', methods=['POST'])
def check_password():
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    try:
        data = request.json
        current_password = data.get('current_password')
        
        if not current_password:
            return jsonify({'success': False, 'message': 'Пароль не указан'}), 400
        
        # Хеш туц туц туц
        hashed_password = hashlib.sha256(current_password.encode('utf-8')).hexdigest()
        
        connection = sqlite3.connect('logicode.db')
        cursor = connection.cursor()
        
        cursor.execute("SELECT password FROM users WHERE email = ?", (session['email'],))
        user = cursor.fetchone()
        connection.close()
        
        if not user:
            return jsonify({'success': False, 'message': 'Пользователь не найден'}), 404
        
        stored_password = user[0]
        
        if hashed_password == stored_password:
            return jsonify({'success': True, 'message': 'Пароль верный'})
        else:
            return jsonify({'success': False, 'message': 'Неверный пароль'}), 400
        
    except Exception as e:
        app.logger.error(f"Ошибка при проверке пароля: {str(e)}")
        return jsonify({'success': False, 'message': f'Ошибка: {str(e)}'}), 500

@app.route('/api/send-verification-code', methods=['POST'])
def send_verification_code():
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    try:
        data = request.json
        action = data.get('action')
        email = session.get('email')
        
        if not email:
            return jsonify({'success': False, 'message': 'Email не указан'}), 400

        import random
        import smtplib
        from email.mime.multipart import MIMEMultipart
        from email.mime.text import MIMEText
        
        fromaddr = "example@mail.ru"
        mypass = "PASS"

        msg = MIMEMultipart()
        msg['From'] = fromaddr
        msg['To'] = email
        
        msg['Subject'] = "Код подтверждения для смены пароля Logicode"

        # Генерируем код
        code = str(random.randint(100000, 999999))
        email_text = f"Ваш код подтверждения для смены пароля: {code}\n\nЕсли вы не запрашивали смену пароля, проигнорируйте это письмо."
            
        msg.attach(MIMEText(email_text, 'plain'))
        
        server = smtplib.SMTP_SSL('smtp.mail.ru', 465)
        server.login(fromaddr, mypass)
        text = msg.as_string()
        server.sendmail(fromaddr, email, text)
        server.quit()
        
        session['verification_code'] = code
        session['verification_action'] = action
        
        return jsonify({'success': True, 'message': 'Код успешно отправлен'})
    
    except Exception as e:
        app.logger.error(f"Ошибка при отправке кода: {str(e)}")
        return jsonify({'success': False, 'message': f'Ошибка: {str(e)}'}), 500

@app.route('/api/change-password', methods=['POST'])
def change_password():
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    try:
        data = request.json
        verification_code = data.get('verification_code')
        new_password = data.get('new_password')
        
        if not verification_code or not new_password:
            return jsonify({'success': False, 'message': 'Не указан код подтверждения или новый пароль'}), 400
        
        stored_code = session.get('verification_code')
        stored_action = session.get('verification_action')
        
        if not stored_code or stored_action != 'change_password':
            return jsonify({'success': False, 'message': 'Недействительный запрос на смену пароля'}), 400
        
        if verification_code != stored_code:
            return jsonify({'success': False, 'message': 'Неверный код подтверждения'}), 400
        
        hashed_password = hashlib.sha256(new_password.encode('utf-8')).hexdigest()
        
        connection = sqlite3.connect('logicode.db')
        cursor = connection.cursor()
        
        cursor.execute("UPDATE users SET password = ? WHERE email = ?", (hashed_password, session['email']))
        connection.commit()
        connection.close()
        
        session.pop('verification_code', None)
        session.pop('verification_action', None)
        
        return jsonify({'success': True, 'message': 'Пароль успешно изменен'})
        
    except Exception as e:
        app.logger.error(f"Ошибка при смене пароля: {str(e)}")
        return jsonify({'success': False, 'message': f'Ошибка: {str(e)}'}), 500

if __name__ == '__main__':
    init_db()
    app.run(use_reloader=True)
