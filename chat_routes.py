from flask import Blueprint, render_template, request, session, redirect, url_for, jsonify
import sqlite3
import g4f
import datetime
import json
import threading
import time
import os

chat_bp = Blueprint('chat', __name__, url_prefix='/chat')

@chat_bp.route('/')
def chat_index():
    if 'email' not in session:
        return redirect(url_for('auth'))
    
    from app import get_user_profile, update_user_time
    update_user_time(session['email'])
    profile_data = get_user_profile(session['email'])
    
    return render_template('chatgpt.html', **profile_data)
import shutil
if os.path.exists('har_and_cookies'):
    shutil.rmtree('har_and_cookies')
@chat_bp.route('/new', methods=['POST'])
def new_chat():
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    # Создаем новый чат
    connection = sqlite3.connect('logicode.db')
    cursor = connection.cursor()
    
    cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
    user_id = cursor.fetchone()[0]
    
    # Создаем новый чат с заголовком "Новый чат"
    current_time = datetime.datetime.now().isoformat()
    cursor.execute("""
        INSERT INTO chats (user_id, title, created_at, updated_at) 
        VALUES (?, ?, ?, ?)
    """, (user_id, "Новый чат", current_time, current_time))
    
    chat_id = cursor.lastrowid
    connection.commit()
    connection.close()
    
    return jsonify({'success': True, 'chat_id': chat_id})

@chat_bp.route('/<int:chat_id>/messages')
def get_chat_messages(chat_id):
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    connection = sqlite3.connect('logicode.db')
    connection.row_factory = sqlite3.Row
    cursor = connection.cursor()
    
    cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
    user_id = cursor.fetchone()['id']
    
    cursor.execute("SELECT * FROM chats WHERE id = ? AND user_id = ?", (chat_id, user_id))
    chat = cursor.fetchone()
    
    if not chat:
        connection.close()
        return jsonify({'success': False, 'message': 'Чат не найден'}), 404
    
    cursor.execute("""
        SELECT role, content, timestamp 
        FROM messages 
        WHERE chat_id = ? 
        ORDER BY timestamp ASC
    """, (chat_id,))
    messages = [dict(row) for row in cursor.fetchall()]
    
    chat_data = dict(chat)
    
    connection.close()
    
    return jsonify({
        'success': True, 
        'chat': chat_data,
        'messages': messages
    })

def get_ai_response(messages, max_retries=3):
    for attempt in range(max_retries):
        try:
            ai_response = g4f.ChatCompletion.create(
                model="gpt-4o",
                messages=messages,
                timeout=30
            )
            
            if ai_response and isinstance(ai_response, str) and len(ai_response.strip()) > 0:
                return ai_response
            else:
                if attempt < max_retries - 1:
                    time.sleep(1)
                    continue
                else:
                    return "Извините, не удалось получить ответ. Пожалуйста, попробуйте еще раз."
        except Exception as e:
            if attempt < max_retries - 1:
                time.sleep(1)
                continue
            else:
                return f"Произошла ошибка при получении ответа: {str(e)}"

    return "Извините, не удалось получить ответ после нескольких попыток."

@chat_bp.route('/api/chat', methods=['POST'])
def api_chat():
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    data = request.json
    user_message = data.get('message')
    chat_id = data.get('chat_id')
    
    if not user_message:
        return jsonify({'success': False, 'message': 'Сообщение не может быть пустым'}), 400
    
    connection = sqlite3.connect('logicode.db')
    cursor = connection.cursor()
    
    cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
    user_id = cursor.fetchone()[0]
    
    cursor.execute("SELECT * FROM chats WHERE id = ? AND user_id = ?", (chat_id, user_id))
    chat = cursor.fetchone()
    
    if not chat:
        connection.close()
        return jsonify({'success': False, 'message': 'Чат не найден'}), 404
    
    current_time = datetime.datetime.now().isoformat()
    cursor.execute("""
        INSERT INTO messages (chat_id, role, content, timestamp) 
        VALUES (?, ?, ?, ?)
    """, (chat_id, 'user', user_message, current_time))
    
    cursor.execute("""
        UPDATE chats 
        SET updated_at = ? 
        WHERE id = ?
    """, (current_time, chat_id))
    
    connection.commit()
    
    try:
        history = data.get('history', [])
        messages = []
        
        if history and isinstance(history, list):
            for msg in history:
                if msg.get('role') in ['user', 'assistant'] and msg.get('content'):
                    messages.append({
                        "role": msg.get('role'),
                        "content": msg.get('content')
                    })
        
        messages.append({"role": "user", "content": user_message})
        
        ai_response = get_ai_response(messages)
        
        cursor.execute("""
            INSERT INTO messages (chat_id, role, content, timestamp) 
            VALUES (?, ?, ?, ?)
        """, (chat_id, 'assistant', ai_response, datetime.datetime.now().isoformat()))
        
        connection.commit()
        
        cursor.execute("SELECT COUNT(*) as msg_count FROM messages WHERE chat_id = ?", (chat_id,))
        msg_count = cursor.fetchone()[0]
        
        if msg_count <= 2:
            new_title = user_message[:30] + "..." if len(user_message) > 30 else user_message
            cursor.execute("UPDATE chats SET title = ? WHERE id = ?", (new_title, chat_id))
            connection.commit()
        
        connection.close()
        
        return jsonify({
            'success': True, 
            'response': ai_response
        })
        
    except Exception as e:
        connection.close()
        return jsonify({'success': False, 'message': f'Ошибка при получении ответа: {str(e)}'}), 500

@chat_bp.route('/<int:chat_id>/rename', methods=['POST'])
def rename_chat(chat_id):
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    data = request.json
    new_title = data.get('title')
    
    if not new_title:
        return jsonify({'success': False, 'message': 'Заголовок не может быть пустым'}), 400
    
    connection = sqlite3.connect('logicode.db')
    cursor = connection.cursor()
    
    cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
    user_id = cursor.fetchone()[0]
    
    cursor.execute("SELECT * FROM chats WHERE id = ? AND user_id = ?", (chat_id, user_id))
    chat = cursor.fetchone()
    
    if not chat:
        connection.close()
        return jsonify({'success': False, 'message': 'Чат не найден'}), 404
    
    cursor.execute("UPDATE chats SET title = ? WHERE id = ?", (new_title, chat_id))
    connection.commit()
    connection.close()
    
    return jsonify({'success': True, 'message': 'Заголовок чата обновлен'})

@chat_bp.route('/<int:chat_id>/delete', methods=['POST'])
def delete_chat(chat_id):
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    connection = sqlite3.connect('logicode.db')
    cursor = connection.cursor()
    
    cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
    user_id = cursor.fetchone()[0]
    
    cursor.execute("SELECT * FROM chats WHERE id = ? AND user_id = ?", (chat_id, user_id))
    chat = cursor.fetchone()
    
    if not chat:
        connection.close()
        return jsonify({'success': False, 'message': 'Чат не найден'}), 404
    
    cursor.execute("DELETE FROM messages WHERE chat_id = ?", (chat_id,))
    
    cursor.execute("DELETE FROM chats WHERE id = ?", (chat_id,))
    
    connection.commit()
    connection.close()
    
    return jsonify({'success': True, 'message': 'Чат удален'})

@chat_bp.route('/all', methods=['GET'])
def get_all_chats():
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    connection = sqlite3.connect('logicode.db')
    connection.row_factory = sqlite3.Row
    cursor = connection.cursor()
    
    cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
    user_id = cursor.fetchone()['id']
    
    # Получаем список чатов
    cursor.execute("""
        SELECT id, title, created_at, updated_at 
        FROM chats 
        WHERE user_id = ? 
        ORDER BY updated_at DESC
    """, (user_id,))
    chats = [dict(row) for row in cursor.fetchall()]
    
    connection.close()
    
    return jsonify({'success': True, 'chats': chats})



