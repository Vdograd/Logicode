from flask import Blueprint, render_template, request, jsonify, session, redirect, url_for, Response
import os
import sqlite3
import uuid
import subprocess
import tempfile
import threading
import time
import json
import shlex
import queue
import sys
import io
import signal
import platform
import functools

templates_bp = Blueprint('templates', __name__)

running_processes = {}
process_inputs = {}
process_outputs = {}
process_queues = {}
process_clients = {}

IS_WINDOWS = platform.system() == 'Windows'

def set_nonblocking(fd):
    if not IS_WINDOWS:
        import fcntl
        flags = fcntl.fcntl(fd, fcntl.F_GETFL)
        fcntl.fcntl(fd, fcntl.F_SETFL, flags | os.O_NONBLOCK)
    else:
        pass

def get_language_icon(language):
    icons = {
        'python': 'fab fa-python',
        'javascript': 'fab fa-js',
        'html': 'fab fa-html5',
        'css': 'fab fa-css3-alt',
        'java': 'fab fa-java',
        'php': 'fab fa-php',
        'cpp': 'fas fa-file-code',
        'ruby': 'fas fa-gem',
        'txt': 'fas fa-file-alt',
        'json': 'fas fa-file-code'
    }
    return icons.get(language.lower(), 'fas fa-file-code')

def get_file_extension(language):
    extensions = {
        'python': '.py',
        'javascript': '.js',
        'html': '.html',
        'css': '.css',
        'java': '.java',
        'php': '.php',
        'cpp': '.cpp',
        'ruby': '.rb',
        'txt': '.txt',
        'json': '.json'
    }
    return extensions.get(language.lower(), '.txt')

def get_run_command(language, file_path):
    commands = {
        'python': ['python', file_path],
        'javascript': ['node', file_path],
        'ruby': ['ruby', file_path],
        'php': ['php', file_path],
        'cpp': ['g++', file_path, '-o', file_path + '.out', '&&', file_path + '.out']
    }
    return commands.get(language.lower())

def get_user_templates(user_id):
    connection = sqlite3.connect('logicode.db')
    connection.row_factory = sqlite3.Row
    cursor = connection.cursor()
    
    cursor.execute("""
        SELECT id, name, language, created_at 
        FROM templates 
        WHERE user_id = ? 
        ORDER BY created_at DESC
    """, (user_id,))
    
    templates = [dict(row) for row in cursor.fetchall()]
    connection.close()
    
    return templates

def get_template_by_id(template_id, user_id):
    connection = sqlite3.connect('logicode.db')
    connection.row_factory = sqlite3.Row
    cursor = connection.cursor()
    
    cursor.execute("""
        SELECT id, name, language, content, created_at 
        FROM templates 
        WHERE id = ? AND user_id = ?
    """, (template_id, user_id))
    
    template = cursor.fetchone()
    connection.close()
    
    if template:
        return dict(template)
    return None

def ensure_user_directory(user_id):
    user_dir = os.path.join('static', 'user', str(user_id))
    if not os.path.exists(user_dir):
        os.makedirs(user_dir)
    return user_dir

def read_output_stream(stream, template_id, is_stderr=False):
    try:
        buffer = ""
        buffer_size = 0
        last_send_time = time.time()
        
        for line in iter(stream.readline, b''):
            line_text = line.decode('utf-8', errors='replace')
            buffer += line_text
            buffer_size += 1
            
            current_time = time.time()
            if buffer_size >= 50 or current_time - last_send_time > 0.1:
                if is_stderr:
                    if template_id in process_outputs:
                        process_outputs[template_id]['stderr'] += buffer
                    
                    if template_id in process_clients:
                        event_data = json.dumps({'error': buffer})
                        for queue in process_clients[template_id]:
                            queue.put(('error_output', event_data))
                else:
                    if template_id in process_outputs:
                        process_outputs[template_id]['stdout'] += buffer
                    if template_id in process_clients:
                        event_data = json.dumps({'output': buffer})
                        for queue in process_clients[template_id]:
                            queue.put(('output', event_data))
                
                buffer = ""
                buffer_size = 0
                last_send_time = current_time
        
        if buffer:
            if is_stderr:
                if template_id in process_outputs:
                    process_outputs[template_id]['stderr'] += buffer
                
                if template_id in process_clients:
                    event_data = json.dumps({'error': buffer})
                    for queue in process_clients[template_id]:
                        queue.put(('error_output', event_data))
            else:
                if template_id in process_outputs:
                    process_outputs[template_id]['stdout'] += buffer
                
                if template_id in process_clients:
                    event_data = json.dumps({'output': buffer})
                    for queue in process_clients[template_id]:
                        queue.put(('output', event_data))
    except Exception as e:
        print(f"Ошибка при чтении потока: {e}")
    finally:
        stream.close()

@templates_bp.route('/templates')
def templates_page():
    if 'email' not in session:
        return redirect(url_for('auth'))
    
    connection = sqlite3.connect('logicode.db')
    cursor = connection.cursor()
    cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
    user_id = cursor.fetchone()[0]
    connection.close()
    
    templates = get_user_templates(user_id)
    
    from app import get_user_profile, update_user_time
    update_user_time(session['email'])
    profile_data = get_user_profile(session['email'])
    
    return render_template('templates.html', templates=templates, get_language_icon=get_language_icon, **profile_data)

@templates_bp.route('/template/editor/<template_id>')
def editor_page(template_id):
    if 'email' not in session:
        return redirect(url_for('auth'))
    
    connection = sqlite3.connect('logicode.db')
    cursor = connection.cursor()
    cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
    user_id = cursor.fetchone()[0]
    connection.close()
    
    template = get_template_by_id(template_id, user_id)
    
    if not template:
        return redirect(url_for('templates.templates_page'))
    
    from app import get_user_profile, update_user_time
    update_user_time(session['email'])
    profile_data = get_user_profile(session['email'])
    
    return render_template('editor.html', template=template, **profile_data)

@templates_bp.route('/api/templates/create', methods=['POST'])
def create_template():
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    data = request.json
    name = data.get('name')
    language = data.get('language')
    
    if not name or not language:
        return jsonify({'success': False, 'message': 'Не указано имя или язык шаблона'}), 400
    
    connection = sqlite3.connect('logicode.db')
    cursor = connection.cursor()
    cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
    user_id = cursor.fetchone()[0]
    
    template_id = str(uuid.uuid4())
    
    user_dir = ensure_user_directory(user_id)
    
    file_extension = get_file_extension(language)
    file_name = f"{template_id}{file_extension}"
    file_path = os.path.join(user_dir, file_name)
    
    with open(file_path, 'w', encoding='utf-8') as f:
        if language == 'python':
            f.write('# Ваш Python код\n\nprint("Привет, мир!")')
        elif language == 'javascript':
            f.write('// Ваш JavaScript код\n\nconsole.log("Привет, мир!");')
        elif language == 'html':
            f.write('<!DOCTYPE html>\n<html>\n<head>\n    <title>Мой шаблон</title>\n</head>\n<body>\n    <h1>Привет, мир!</h1>\n</body>\n</html>')
        elif language == 'css':
            f.write('/* Ваш CSS код */\n\nbody {\n    font-family: Arial, sans-serif;\n    background-color: #f0f0f0;\n}')
        elif language == 'java':
            f.write('public class Main {\n    public static void main(String[] args) {\n        System.out.println("Привет, мир!");\n    }\n}')
        elif language == 'php':
            f.write('<?php\n// Ваш PHP код\n\necho "Привет, мир!";\n?>')
        elif language == 'cpp':
            f.write('#include <iostream>\n\nint main() {\n    std::cout << "Привет, мир!" << std::endl;\n    return 0;\n}')
        elif language == 'ruby':
            f.write('# Ваш Ruby код\n\nputs "Привет, мир!"')
        else:
            f.write('')
    
    try:
        cursor.execute("""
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
        """)
        
        cursor.execute("""
            INSERT INTO templates (id, user_id, name, language, content, file_path)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (template_id, user_id, name, language, '', file_path))
        
        connection.commit()
        connection.close()
        
        return jsonify({
            'success': True,
            'template_id': template_id,
            'message': 'Шаблон успешно создан'
        })
    except Exception as e:
        connection.rollback()
        connection.close()
        return jsonify({'success': False, 'message': str(e)}), 500

# API для сохранения шаблона
@templates_bp.route('/api/templates/save/<template_id>', methods=['POST'])
def save_template(template_id):
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    data = request.json
    content = data.get('content', '')
    
    connection = sqlite3.connect('logicode.db')
    cursor = connection.cursor()
    cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
    user_id = cursor.fetchone()[0]
    
    cursor.execute("""
        SELECT file_path FROM templates 
        WHERE id = ? AND user_id = ?
    """, (template_id, user_id))
    
    template = cursor.fetchone()
    
    if not template:
        connection.close()
        return jsonify({'success': False, 'message': 'Шаблон не найден'}), 404
    
    file_path = template[0]
    
    try:
        with open(file_path, 'w', encoding='utf-8') as f:
            f.write(content)
        
        cursor.execute("""
            UPDATE templates 
            SET content = ? 
            WHERE id = ? AND user_id = ?
        """, (content, template_id, user_id))
        
        connection.commit()
        connection.close()
        
        return jsonify({
            'success': True,
            'message': 'Шаблон успешно сохранен'
        })
    except Exception as e:
        connection.rollback()
        connection.close()
        return jsonify({'success': False, 'message': str(e)}), 500

def run_code_thread(template_id, command, timeout=30):
    try:
        stdout_queue = queue.Queue()
        stderr_queue = queue.Queue()
        process_queues[template_id] = {
            'stdout': stdout_queue,
            'stderr': stderr_queue
        }
        
        process_clients[template_id] = []
        
        process = subprocess.Popen(
            command,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            bufsize=0,
            universal_newlines=False,
            shell=False
        )
        
        running_processes[template_id] = process
        process_outputs[template_id] = {'stdout': '', 'stderr': ''}
        process_inputs[template_id] = []
        
        if not IS_WINDOWS:
            set_nonblocking(process.stdout.fileno())
            set_nonblocking(process.stderr.fileno())
        
        stdout_thread = threading.Thread(target=read_output_stream, args=(process.stdout, template_id, False))
        stderr_thread = threading.Thread(target=read_output_stream, args=(process.stderr, template_id, True))
        
        stdout_thread.daemon = True
        stderr_thread.daemon = True
        
        stdout_thread.start()
        stderr_thread.start()
        
        start_time = time.time()
        while process.poll() is None and time.time() - start_time < timeout:
            if template_id in process_inputs and process_inputs[template_id]:
                input_data = process_inputs[template_id].pop(0)
                try:
                    process.stdin.write((input_data + '\n').encode('utf-8'))
                    process.stdin.flush()
                except:
                    pass
            
            time.sleep(0.01)
        
        if process.poll() is None:
            if IS_WINDOWS:
                subprocess.call(['taskkill', '/F', '/T', '/PID', str(process.pid)])
            else:
                process.terminate()
                try:
                    process.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    process.kill()
            
            error_message = "\nПроцесс был остановлен из-за превышения времени выполнения."
            if template_id in process_queues:
                process_queues[template_id]['stderr'].put(error_message)
            if template_id in process_outputs:
                process_outputs[template_id]['stderr'] += error_message
            
            if template_id in process_clients:
                event_data = json.dumps({'error': error_message})
                for client_queue in process_clients[template_id]:
                    client_queue.put(('error_output', event_data))
        
        stdout_thread.join(1)
        stderr_thread.join(1)
        
        if process.stdin:
            process.stdin.close()
        
        if template_id in process_clients:
            event_data = json.dumps({'status': 'completed'})
            for client_queue in process_clients[template_id]:
                client_queue.put(('end', event_data))
        
        if template_id in running_processes:
            del running_processes[template_id]
    
    except Exception as e:
        error_message = f"\nОшибка при выполнении кода: {str(e)}"
        if template_id in process_queues:
            process_queues[template_id]['stderr'].put(error_message)
        if template_id in process_outputs:
            process_outputs[template_id]['stderr'] += error_message
        
        if template_id in process_clients:
            event_data = json.dumps({'error': error_message})
            for client_queue in process_clients[template_id]:
                client_queue.put(('error_output', event_data))
                client_queue.put(('end', json.dumps({'status': 'error'})))
        
        if template_id in running_processes:
            del running_processes[template_id]

@templates_bp.route('/api/templates/run', methods=['POST'])
def run_template():
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    data = request.json
    template_id = data.get('template_id')
    code = data.get('code')
    language = data.get('language')
    
    if not template_id or not code or not language:
        return jsonify({'success': False, 'message': 'Не указан ID шаблона, код или язык'}), 400
    
    connection = sqlite3.connect('logicode.db')
    cursor = connection.cursor()
    cursor.execute("SELECT id FROM users WHERE email = ?", (session['email'],))
    user_id = cursor.fetchone()[0]
    connection.close()
    
    try:
        file_extension = get_file_extension(language)
        with tempfile.NamedTemporaryFile(suffix=file_extension, delete=False, mode='w', encoding='utf-8') as temp_file:
            temp_file.write(code)
            temp_file_path = temp_file.name
        
        command = get_run_command(language, temp_file_path)
        
        if not command:
            os.unlink(temp_file_path)
            return jsonify({'success': False, 'message': 'Язык не поддерживает выполнение кода'}), 400
        
        if template_id in running_processes:
            try:
                running_processes[template_id].terminate()
                time.sleep(0.5)
                if running_processes[template_id].poll() is None:
                    running_processes[template_id].kill()
                del running_processes[template_id]
            except:
                pass
        
        if template_id in process_outputs:
            del process_outputs[template_id]
        if template_id in process_queues:
            del process_queues[template_id]
        if template_id in process_clients:
            del process_clients[template_id]
        
        process_inputs[template_id] = []
        
        thread = threading.Thread(target=run_code_thread, args=(template_id, command))
        thread.daemon = True
        thread.start()
        
        time.sleep(0.1)
        
        stdout_output = ""
        stderr_output = ""
        
        if template_id in process_queues:
            while not process_queues[template_id]['stdout'].empty():
                line = process_queues[template_id]['stdout'].get_nowait()
                stdout_output += line
                process_outputs[template_id]['stdout'] += line
            
            while not process_queues[template_id]['stderr'].empty():
                line = process_queues[template_id]['stderr'].get_nowait()
                stderr_output += line
                process_outputs[template_id]['stderr'] += line
        
        running = template_id in running_processes
        
        return jsonify({
            'success': True,
            'output': stdout_output,
            'error': stderr_output,
            'running': running
        })
    
    except Exception as e:
        print(e)
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        try:
            os.unlink(temp_file_path)
        except:
            pass

# API для отправки ввода в запущенный процесс
@templates_bp.route('/api/templates/input', methods=['POST'])
def send_input():
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401

    data = request.json
    template_id = data.get('template_id')
    input_data = data.get('input')
    is_shell = data.get('is_shell', False)

    if not template_id or input_data is None:
        return jsonify({'success': False, 'message': 'Не указан ID шаблона или ввод'}), 400

    if is_shell and (input_data.startswith('pip ') or input_data.startswith('npm ')):
        try:
            stdout_queue = queue.Queue()
            stderr_queue = queue.Queue()
            
            if input_data.startswith('pip '):
                cmd_process = subprocess.Popen(
                    input_data,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=False,
                    shell=True
                )
            elif input_data.startswith('npm'):
                if os.name == 'nt':  # Windows
                    NPM_PATH = r"C:\Program Files\nodejs\npm.cmd"
                else:  # Linux/Mac
                    NPM_PATH = "npm"
                
                cmd_parts = shlex.split(input_data)
                
                cmd_parts[0] = NPM_PATH
                
                cmd_process = subprocess.Popen(
                    cmd_parts,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=False
                )
            
            if not IS_WINDOWS:
                set_nonblocking(cmd_process.stdout.fileno())
                set_nonblocking(cmd_process.stderr.fileno())
            
            stdout_thread = threading.Thread(target=read_output_stream, args=(cmd_process.stdout, template_id, False))
            stderr_thread = threading.Thread(target=read_output_stream, args=(cmd_process.stderr, template_id, True))
            
            stdout_thread.daemon = True
            stderr_thread.daemon = True
            
            stdout_thread.start()
            stderr_thread.start()
            
            cmd_process.wait(timeout=30)
            
            stdout_thread.join(1)
            stderr_thread.join(1)
            
            stdout_output = ""
            stderr_output = ""
            
            if template_id in process_queues:
                while not process_queues[template_id]['stdout'].empty():
                    stdout_output += process_queues[template_id]['stdout'].get_nowait()
                
                while not process_queues[template_id]['stderr'].empty():
                    stderr_output += process_queues[template_id]['stderr'].get_nowait()
            
            return jsonify({
                'success': True,
                'output': stdout_output,
                'error': stderr_output
            })
        except Exception as e:
            print(e)
            return jsonify({
                'success': False,
                'message': f'Ошибка при выполнении команды: {str(e)}'
            }), 500

    if template_id not in running_processes:
        return jsonify({'success': False, 'message': 'Процесс не запущен'}), 400

    if template_id in process_inputs:
        process_inputs[template_id].append(input_data)

    time.sleep(0.1)

    stdout_output = ""
    stderr_output = ""
    
    if template_id in process_queues:
        while not process_queues[template_id]['stdout'].empty():
            line = process_queues[template_id]['stdout'].get_nowait()
            stdout_output += line
            process_outputs[template_id]['stdout'] += line
        
        while not process_queues[template_id]['stderr'].empty():
            line = process_queues[template_id]['stderr'].get_nowait()
            stderr_output += line
            process_outputs[template_id]['stderr'] += line

    return jsonify({
        'success': True,
        'output': stdout_output,
        'error': stderr_output
    })

@templates_bp.route('/api/templates/stop', methods=['POST'])
def stop_template():
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    data = request.json
    template_id = data.get('template_id')
    
    if not template_id:
        return jsonify({'success': False, 'message': 'Не указан ID шаблона'}), 400
    
    if template_id not in running_processes:
        return jsonify({'success': True, 'message': 'Процесс не запущен'})
    
    try:
        if IS_WINDOWS:
            subprocess.call(['taskkill', '/F', '/T', '/PID', str(running_processes[template_id].pid)])
        else:
            running_processes[template_id].terminate()
            try:
                running_processes[template_id].wait(timeout=2)
            except subprocess.TimeoutExpired:
                running_processes[template_id].kill()
        
        if template_id in process_queues:
            process_queues[template_id]['stderr'].put("\nПроцесс был остановлен пользователем.")
        
        if template_id in process_clients:
            event_data = json.dumps({'status': 'stopped'})
            for client_queue in process_clients[template_id]:
                client_queue.put(('end', event_data))
        
        del running_processes[template_id]
        
        return jsonify({'success': True, 'message': 'Процесс успешно остановлен'})
    except Exception as e:
        print(e)
        return jsonify({'success': False, 'message': str(e)}), 500
    
@templates_bp.route('/api/templates/stream/<template_id>')
def stream_output(template_id):
    if 'email' not in session:
        return jsonify({'success': False, 'message': 'Не авторизован'}), 401
    
    if template_id not in running_processes and template_id not in process_queues:
        return jsonify({'success': False, 'message': 'Процесс не запущен'}), 400
    
    client_queue = queue.Queue()
    
    if template_id not in process_clients:
        process_clients[template_id] = []
    process_clients[template_id].append(client_queue)
    
    def generate():
        try:
            yield "retry: 1000\n\n"
            
            stdout_buffer = ""
            stderr_buffer = ""
            last_send_time = time.time()
            
            while True:
                try:
                    try:
                        event_type, event_data = client_queue.get(block=False)
                        
                        yield f"event: {event_type}\ndata: {event_data}\n\n"
                        
                        if event_type == 'end':
                            break
                    except queue.Empty:
                        current_time = time.time()
                        
                        if (current_time - last_send_time > 0.1 or template_id not in running_processes) and (stdout_buffer or stderr_buffer):
                            if stdout_buffer:
                                yield f"event: output\ndata: {json.dumps({'output': stdout_buffer})}\n\n"
                                stdout_buffer = ""
                            
                            if stderr_buffer:
                                yield f"event: error_output\ndata: {json.dumps({'error': stderr_buffer})}\n\n"
                                stderr_buffer = ""
                            
                            last_send_time = current_time
                        
                        if template_id not in running_processes and not stdout_buffer and not stderr_buffer:
                            yield "event: end\ndata: {\"status\": \"completed\"}\n\n"
                            break
                        
                        time.sleep(0.01)
                except Exception as e:
                    print(f"Ошибка при обработке данных: {e}")
                    yield f"event: error_output\ndata: {json.dumps({'error': str(e)})}\n\n"
                    yield "event: end\ndata: {\"status\": \"error\"}\n\n"
                    break
        finally:
            if template_id in process_clients and client_queue in process_clients[template_id]:
                process_clients[template_id].remove(client_queue)
    
    return Response(generate(), mimetype='text/event-stream')
