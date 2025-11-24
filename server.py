import os
import subprocess
import tempfile
import json
import logging
from flask import Flask, request, jsonify
import requests
from bs4 import BeautifulSoup

app = Flask(__name__)

# Configuration (replace with your actual Africastalking credentials)
AFRICASTALKING_USERNAME = "sandbox"  # Use "sandbox" for sandbox
AFRICASTALKING_API_KEY = "atsk_fd376e94320a7665343fc27f0293dd4fdce9c3031335c658e9b744e0f2107399fad069b6"  # Replace with your sandbox API key
AFRICASTALKING_SMS_URL = "https://api.sandbox.africastalking.com/version1/messaging"
DOCKER_IMAGE_NAME = "security_analyzer_sandbox"  # Name for your Docker image
DOCKERFILE_CONTENT = """
FROM python:3.11-slim-buster
WORKDIR /app
RUN pip install --no-cache-dir requests beautifulsoup4
COPY analyze.py /app/
CMD ["python", "/app/analyze.py", ""] #Added CMD instruction, so the container can run the script directly
"""
ANALYZE_PY_CONTENT = """
import requests
from bs4 import BeautifulSoup
import ssl
import json
import sys
import logging
from urllib.parse import urljoin

# Set up basic logging within the Docker container
logging.basicConfig(level=logging.INFO,
                    format='%(asctime)s - %(levelname)s - %(message)s')


def get_certificate_info(hostname):
    '''Gets certificate information'''
    try:
        context = ssl.create_default_context()
        with requests.get(f"https://{hostname}", stream=True,
                            verify=context, timeout=10) as response:
            cert = response.connection.sock.getpeercert()
            if not cert:
                logging.warning(f"No certificate found for {hostname}")
                return "No certificate found"
            return {
                'subject': dict(x[0] for x in cert.get('subject')),
                'issuer': dict(x[0] for x in cert.get('issuer')),
                'notBefore': cert.get('notBefore'),
                'notAfter': cert.get('notAfter'),
            }
    except Exception as e:
        logging.error(f"Error getting certificate info for {hostname}: {e}")
        return str(e)



def analyze_headers(url):
    '''Analyzes the security headers'''
    try:
        response = requests.head(url, allow_redirects=True, timeout=10)
        headers = response.headers
        security_headers = {}
        if 'Strict-Transport-Security' not in headers:
            security_headers['HSTS'] = 'Missing'
        if 'Content-Security-Policy' not in headers:
            security_headers['CSP'] = 'Missing'
        if 'X-Frame-Options' not in headers:
            security_headers['X-Frame-Options'] = 'Missing'
        if 'X-Content-Type-Options' not in headers:
            security_headers['X-Content-Type-Options'] = 'Missing'
        if 'Referrer-Policy' not in headers:
            security_headers['Referrer-Policy'] = 'Missing'
        return security_headers
    except requests.exceptions.RequestException as e:
        logging.error(f"Request error analyzing headers for {url}: {e}")
        return {'error': f"Request error: {e}"}
    except Exception as e:
        logging.error(f"Error analyzing headers for {url}: {e}")
        return {'error': str(e)}



def analyze_content(url):
    '''Analyzes content of the website'''
    try:
        response = requests.get(url, timeout=10)
        response.raise_for_status()
        soup = BeautifulSoup(response.content, 'html.parser')
        base_url = response.url  # Get the actual URL after redirects
        script_srcs = [
            urljoin(base_url, script.get('src'))
            for script in soup.find_all('script')
            if script.get('src')
        ]
        link_hrefs = [
            urljoin(base_url, link.get('href'))
            for link in soup.find_all('link')
            if link.get('href')
        ]
        form_actions = [
            urljoin(base_url, form.get('action'))
            for form in soup.find_all('form')
            if form.get('action')
        ]
        return {
            'script_sources': script_srcs,
            'link_hrefs': link_hrefs,
            'form_actions': form_actions,
        }
    except requests.exceptions.RequestException as e:
        logging.error(f"Request error analyzing content for {url}: {e}")
        return {'error': f"Request error: {e}"}
    except Exception as e:
        logging.error(f"Error analyzing content for {url}: {e}")
        return {'error': str(e)}


if __name__ == "__main__":
    if len(sys.argv) > 1:
        target_url = sys.argv[1]
        hostname = target_url.split('//')[-1].split('/')[0]
        logging.info(f"Analyzing website: {target_url}")

        certificate_info = get_certificate_info(hostname)
        headers_analysis = analyze_headers(target_url)
        content_analysis = analyze_content(target_url)

        results = {
            'certificate': certificate_info,
            'headers': headers_analysis,
            'content': content_analysis,
        }
        print(json.dumps(results))
    else:
        print("Error: No URL provided to the analysis script.")
        logging.error("No URL provided to the analysis script.")
"""


# Set up logging
logging.basicConfig(level=logging.INFO,
                    format='%(asctime)s - %(levelname)s - %(message)s')


def send_sms(phone_number, message):
    """Sends an SMS message using the Africa's Talking API."""
    headers = {
        'Content-Type': 'application/x-www-form-urlencoded',
        'apikey': AFRICASTALKING_API_KEY,
    }
    payload = {
        'username': AFRICASTALKING_USERNAME,
        'to': phone_number,
        'message': message,
    }
    try:
        logging.info(f"Sending SMS to {phone_number}: {message}")
        response = requests.post(AFRICASTALKING_SMS_URL,
                                 headers=headers, data=payload, timeout=10)
        response.raise_for_status()  # Raise for bad status codes
        logging.info(f"SMS sent successfully. Response: {response.text}")
        return response.json()
    except requests.exceptions.RequestException as e:
        logging.error(f"SMS sending failed: {e}")
        return None
    except Exception as e:
        logging.error(f"Error sending SMS: {e}")
        return None



def analyze_cookies(cookies):
    """Analyzes cookies for security risks.

    Args:
        cookies (list): A list of cookies to analyze.

    Returns:
        list: A list of dictionaries representing the security risks found
              in cookies.
    """
    risks = []
    for cookie in cookies:
        if not cookie.get('secure'):
            risks.append({
                'category': 'Insecure Cookie',
                'description': f"Cookie '{cookie['name']}' is not secure.",
                'severity': 'High',
            })
        if not cookie.get('httpOnly'):
            risks.append({
                'category': 'Missing HttpOnly Attribute',
                'description': f"Cookie '{cookie['name']}' is missing the"
                               " HttpOnly attribute.",
                'severity': 'Medium',
            })
        if not cookie.get('sameSite'):
            risks.append({
                'category': 'Missing SameSite Attribute',
                'description': f"Cookie '{cookie['name']}' is missing the"
                               " SameSite attribute.",
                'severity': 'Medium',
            })
    return risks



def format_sms_message(risks):
    """Formats the security risks into a readable SMS message."""
    if not risks:
        return "No significant security risks found."
    else:
        message = "Security Risks Found:\n"
        for risk in risks:
            message += (f"- [{risk['severity']}] {risk['category']}:"
                        f" {risk['description']}\n")
        message += "\nFor a detailed report, check the browser extension."
        return message


def analyze_website_in_sandbox(url):
    """Analyzes a website for security risks using a sandboxed environment (Docker)."""
    try:
        # Create a temporary directory to mount into the container
        with tempfile.TemporaryDirectory() as tmpdir:
            # Create a script inside the temporary directory to perform the
            # analysis
            analysis_script_path = os.path.join(tmpdir, "analyze.py")
            with open(analysis_script_path, "w") as f:
                f.write(ANALYZE_PY_CONTENT)

            # Construct the Docker command
            docker_command = [
                "docker",
                "run",
                "--rm",
                "-v",
                f"{tmpdir}:/app",
                DOCKER_IMAGE_NAME,
                url,  # Pass the URL as a command-line argument to the container
            ]
            logging.info(f"Running docker command: {docker_command}")
            # Execute the Docker command
            process = subprocess.run(docker_command, capture_output=True,
                                     text=True, timeout=60)

            if process.returncode == 0:
                try:
                    result = json.loads(process.stdout)
                    logging.info(
                        f"Docker analysis successful for {url}. Result: {result}")
                    return result
                except json.JSONDecodeError:
                    logging.error(
                        "Error decoding JSON from Docker output:"
                        f" {process.stdout}")
                    return None
            else:
                logging.error(
                    f"Docker analysis failed for {url}. Return code:"
                    f" {process.returncode}, Stderr: {process.stderr}, Stdout:"
                    f" {process.stdout}")
                return None

    except FileNotFoundError:
        print("Error: Docker command not found. Please ensure Docker is"
              " installed and in your PATH.")
        logging.error(
            "Docker command not found. Please ensure Docker is installed and"
            " in your PATH.")
        return None
    except subprocess.TimeoutExpired:
        print(f"Error: Website analysis for {url} timed out.")
        logging.error(f"Website analysis for {url} timed out.")
        return None
    except Exception as e:
        print(f"An unexpected error occurred during website analysis: {e}")
        logging.error(
            f"An unexpected error occurred during website analysis: {e}")
        return None


@app.route('/analyze', methods=['POST'])
def analyze_endpoint():
    """
    Endpoint to receive a URL and cookies from the extension, analyze it,
    and send an SMS report.
    """
    data = request.get_json()
    if not data or 'url' not in data or 'phoneNumber' not in data or 'cookies' not in data:
        logging.error(f"Invalid request: {data}")
        return jsonify(
            {'error': 'Invalid request. Missing URL, phone number, or cookies.'}), 400

    url = data['url']
    phone_number = data['phoneNumber']
    cookies = data['cookies']  # Get cookies from the request
    logging.info(
        "Received analysis request for URL: %s, Phone Number: %s, Cookies: %s",
        url, phone_number, cookies)

    # Analyze the website for security risks
    website_risks = analyze_website_in_sandbox(url)
    if website_risks is None:  # Checks if the analyze_website_in_sandbox returns None
        logging.error(f'Failed to analyze website {url}')
        return jsonify({'error': f'Failed to analyze website {url}'}), 500

    # Analyze cookies for security risks
    cookie_risks = analyze_cookies(cookies)

    # Combine risks from website and cookies
    all_risks = []

    if isinstance(website_risks, dict):
        header_risks = website_risks.get('headers', {})
        if header_risks:
            for header, status in header_risks.items():
                if status == 'Missing':
                    all_risks.append({
                        'category': 'Missing Security Header',
                        'description': f'The header "{header}" is missing.',
                        'severity': 'Medium',
                    })
        cert_info = website_risks.get('certificate', {})
        if isinstance(cert_info, str):
            all_risks.append({
                'category': 'Certificate Error',
                'description': f'Error retrieving certificate: {cert_info}',
                'severity': 'High',
            })
        elif isinstance(cert_info, dict):
            # Add more certificate checks if needed
            pass
        content_info = website_risks.get('content', {})
        if isinstance(content_info, dict) and content_info.get('error'):
            all_risks.append({
                'category': 'Content Analysis Error',
                'description': f'Error analyzing content: {content_info["error"]}',
                'severity': 'Medium',
            })
    elif isinstance(website_risks, list):
        all_risks.extend(
            website_risks)  # In case analyze_website returns a list directly

    all_risks.extend(cookie_risks)
    logging.info(f"Combined Risks: {all_risks}")

    sms_message = format_sms_message(all_risks)
    sms_response = send_sms(phone_number, sms_message)

    if sms_response:
        return jsonify({
            'success': True,
            'message': 'Analysis complete. SMS report sent.',
            'sms_response': sms_response,
            'risks': [
                risk.__dict__ if hasattr(risk, "__dict__") else risk
                for risk in all_risks
            ]
        }), 200
    else:
        return jsonify({
            'success': False,
            'message': 'Analysis complete, but failed to send SMS.',
            'risks': [
                risk.__dict__ if hasattr(risk, "__dict__") else risk
                for risk in all_risks
            ]
        }), 200  # still 200 because analysis was successful.


if __name__ == '__main__':
    # Build the Docker image if it doesn't exist
    try:
        subprocess.run(["docker", "image", "inspect", DOCKER_IMAGE_NAME],
                       check=True, capture_output=True)
        logging.info(f"Docker image '{DOCKER_IMAGE_NAME}' found.")
    except subprocess.CalledProcessError:
        print(f"Docker image '{DOCKER_IMAGE_NAME}' not found. Building...")
        logging.info(f"Docker image '{DOCKER_IMAGE_NAME}' not found. Building...")
        with tempfile.TemporaryDirectory() as build_dir:
            dockerfile_path = os.path.join(build_dir, "Dockerfile")
            with open(dockerfile_path, "w") as df:
                df.write(DOCKERFILE_CONTENT)
            with open(os.path.join(build_dir, "analyze.py"), "w") as af:
                af.write(ANALYZE_PY_CONTENT)
            build_command = ["docker", "build", "-t", DOCKER_IMAGE_NAME,
                             build_dir]
            logging.info(f"Running docker build command: {build_command}")
            build_process = subprocess.run(build_command, check=True,
                                             capture_output=True)
            if build_process.returncode != 0:
                logging.error(
                    "Docker image build failed. Return code: %s, Stderr: %s,"
                    " Stdout: %s",
                    build_process.returncode,
                    build_process.stderr.decode('utf-8'),  # Decode
                    build_process.stdout.decode('utf-8')) # Decode
                print("Docker build failed. See logs for details.")
                exit(1)  # Exit if the Docker build fails
            logging.info(f"Docker image '{DOCKER_IMAGE_NAME}' built"
                         " successfully.")
            print(f"Docker image '{DOCKER_IMAGE_NAME}' built successfully.")

    app.run(debug=True, host='0.0.0.0',
            port=5000)  # Explicitly set the port to 5000
