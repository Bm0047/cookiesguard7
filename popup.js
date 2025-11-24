const checkButton = document.getElementById('check-button');
const phoneNumberInput = document.getElementById('phone-number-input');
const cookieInfoContainer = document.getElementById('cookie-info');
const modeToggle = document.getElementById('mode-toggle');
const blockToggle = document.getElementById('block-toggle');
const redirectToggle = document.getElementById('redirect-toggle');
const popupToggle = document.getElementById('popup-toggle');
const fetchTermsButton = document.getElementById('fetch-terms-button');
const urlInput = document.getElementById('url-input');
const termsFeedbackContainer = document.getElementById('terms-feedback');
const riskFeedbackContainer = document.getElementById('risk-feedback');
const blockAdsCheckbox = blockToggle;
const preventRedirectsCheckbox = redirectToggle;
const blockPopupsCheckbox = popupToggle;
const blockCookiesCheckbox = blockToggle;
const analysisFeedback = document.createElement('div'); // Element to show analysis status
analysisFeedback.id = 'analysis-feedback';
checkButton.parentNode.insertBefore(analysisFeedback, checkButton.nextSibling); // Add below the button
const cookieRisksDisplay = document.createElement('div'); // Element to display cookie risks
cookieRisksDisplay.id = 'cookie-risks-display';
checkButton.parentNode.insertBefore(cookieRisksDisplay, analysisFeedback.nextSibling); // Add below feedback

// --- Africa's Talking API Credentials (Sandbox) ---
const apiKey = 'atsk_83e5a6ab76a1c8f3e14a76b0b3782e5a24cc5db40cdaa0543a6bcbab18c2ca636a0c030e';
const africastalkingUsername = 'sandbox'; // Ensure this is your correct username
const smsUrl = 'https://api.sandbox.africastalking.com/version1/messaging'; // Sandbox endpoint

// --- Ad Blocking Logic ---
const adDomains = ['dns@adguard.com'];

document.addEventListener('DOMContentLoaded', () => {
    const isDarkMode = localStorage.getItem('darkMode') === 'true';
    setMode(isDarkMode);
    modeToggle.checked = isDarkMode;

    const isBlockingEnabled = localStorage.getItem('blockAds') === 'true';
    blockToggle.checked = isBlockingEnabled;

    const isRedirectPreventionEnabled = localStorage.getItem('preventRedirect') === 'true';
    redirectToggle.checked = isRedirectPreventionEnabled;

    const isPopupBlockingEnabled = localStorage.getItem('blockPopups') === 'true';
    popupToggle.checked = isPopupBlockingEnabled;

    if (isBlockingEnabled) {
        blockAdsAndCookies();
    }
    if (isRedirectPreventionEnabled) {
        preventRedirection();
    }
    if (isPopupBlockingEnabled) {
        blockPopups();
    }
});

chrome.webRequest.onBeforeRequest.addListener(
    details => {
        if (blockAdsCheckbox.checked && adDomains.some(domain => details.url.includes(domain))) {
            console.log('Ad blocked:', details.url);
            return { cancel: true };
        }
    },
    { urls: ["<all_urls>"] },
    ["blocking"]
);

// --- Redirect Prevention Logic ---
const redirectThreshold = 3;
const redirectHistory = {};

chrome.webRequest.onBeforeRedirect.addListener(
    details => {
        if (preventRedirectsCheckbox.checked) {
            if (!redirectHistory[details.tabId]) {
                redirectHistory[details.tabId] = [];
            }
            redirectHistory[details.tabId].push(details.url);

            if (redirectHistory[details.tabId].length > redirectThreshold) {
                console.warn('Potential redirect chain detected, blocking:', details.url);
                delete redirectHistory[details.tabId];
                return { cancel: true };
            }
        }
    },
    { urls: ["<all_urls>"] }
);

chrome.webRequest.onCompleted.addListener(
    details => {
        if (redirectHistory[details.tabId]) {
            delete redirectHistory[details.tabId];
        }
    },
    { urls: ["<all_urls>"] }
);

chrome.webRequest.onErrorOccurred.addListener(
    details => {
        if (redirectHistory[details.tabId]) {
            delete redirectHistory[details.tabId];
        }
    },
    { urls: ["<all_urls>"] }
);

modeToggle.addEventListener('change', () => {
    const isDarkMode = modeToggle.checked;
    setMode(isDarkMode);
});

function setMode(isDarkMode) {
    document.body.style.backgroundColor = isDarkMode ? '#333' : '#f9f9f9';
    document.body.style.color = isDarkMode ? '#fff' : '#333';
    localStorage.setItem('darkMode', isDarkMode);
}

blockToggle.addEventListener('change', () => {
    const isBlockingEnabled = blockToggle.checked;
    localStorage.setItem('blockAds', isBlockingEnabled);
    if (isBlockingEnabled) {
        alert('Ad and cookie blocking is enabled.');
        blockAdsAndCookies();
    } else {
        alert('Ad and cookie blocking is disabled.');
        allowAdsAndCookies();
    }
});

function blockAdsAndCookies() {
    console.log("Ads and cookies are being blocked (using webRequest and potentially content scripts).");
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const currentUrl = tabs[0].url;
        chrome.cookies.getAll({ url: currentUrl }, (cookies) => {
            cookies.forEach(cookie => {
                chrome.cookies.remove({ url: currentUrl, name: cookie.name });
                console.log(`Blocked cookie on enable: ${cookie.name}`);
            });
            if (cookies.length > 0) {
                alert('Existing cookies on this site have been cleared.');
            }
        });
    });
}

function allowAdsAndCookies() {
    console.log("Ads and cookies are allowed (browser defaults).");
}

redirectToggle.addEventListener('change', () => {
    const isRedirectPreventionEnabled = redirectToggle.checked;
    localStorage.setItem('preventRedirect', isRedirectPreventionEnabled);
    if (isRedirectPreventionEnabled) {
        alert('Redirection prevention is enabled.');
        preventRedirection();
    } else {
        alert('Redirection prevention is disabled.');
        allowRedirection();
    }
});

function preventRedirection() {
    console.log("Redirection prevention is enabled (using webRequest).");
}

function allowRedirection() {
    console.log("Redirection is allowed (browser defaults).");
}

popupToggle.addEventListener('change', () => {
    const isPopupBlockingEnabled = popupToggle.checked;
    localStorage.setItem('blockPopups', isPopupBlockingEnabled);
    if (isPopupBlockingEnabled) {
        alert('Popup blocking is enabled.');
        blockPopups();
    } else {
        alert('Popup blocking is disabled.');
        allowPopups();
    }
});

function blockPopups() {
    console.log("Popup blocking is enabled (potentially using chrome.windows and content scripts).");
}

function allowPopups() {
    console.log("Popups are allowed (browser defaults).");
}

fetchTermsButton.addEventListener('click', () => {
    const url = urlInput.value;
    if (!url) {
        alert('Please enter a URL for the terms and conditions.');
        return;
    }

    fetch(url)
        .then(response => response.text())
        .then(data => {
            analyzeTermsAndConditions(data);
        })
        .catch(error => {
            console.error('Error fetching terms and conditions:', error);
            alert('Failed to fetch terms and conditions. Please check the URL and your connection.');
        });
});

async function fetchTermsAndPolicies(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error('Network response was not ok');
    }
    const html = await response.text();
    const terms = extractTextFromHTML(html);
    return terms;
}

function extractTextFromHTML(html) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const paragraphs = doc.querySelectorAll('p');
    return Array.from(paragraphs).map(p => p.innerText).join(' ');
}

function analyzeTermsForRisks(terms) {
    const detectedRisks = [];
    const riskKeywords = [
        "security breach", "data breach", "unauthorized access", "vulnerability", "cyberattack",
        "data manipulation", "information alteration", "deceptive practices", "misleading information", "false advertising"
    ];
    const owaspKeywords = {
        "Broken Access Control": ["access control", "privilege escalation", "idor", "insecure direct object references"],
        "Cryptographic Failures": ["cryptographic", "encryption", "hashing", "ssl", "tls", "key management"],
        "Injection (SQL, XSS, Command)": ["injection", "sql injection", "xss", "cross-site scripting", "command injection"],
        "Insecure Design": ["insecure design", "threat modeling", "security by design"],
        "Security Misconfiguration": ["misconfiguration", "default password", "unnecessary services", "http headers"],
        "Vulnerable and Outdated Components": ["vulnerable component", "outdated software", "patch management", "zero-day"],
        "Identification and Authentication Failures": ["authentication", "session management", "password policy", "multi-factor authentication"],
        "Software and Data Integrity Failures": ["data integrity", "code integrity", "ci/cd security", "supply chain security"],
        "Security Logging and Monitoring Failures": ["logging", "monitoring", "intrusion detection", "security logs", "siem"],
        "Server-Side Request Forgery (SSRF)": ["ssrf", "server-side request forgery"],
        "Insecure Direct Object References (IDOR)": ["idor", "insecure direct object references"],
        "Cross-Site Request Forgery (CSRF)": ["csrf", "cross-site request forgery", "session riding"],
        "File Upload Vulnerabilities": ["file upload", "unrestricted file upload", "file extension"],
        "Denial of Service (DoS) and Distributed Denial of Service (DDoS)": ["dos", "ddos", "denial of service"],
        "Man-in-the-Middle (MitM) Attacks": ["man-in-the-middle", "mitm", "eavesdropping", "packet sniffing"],
        "Clickjacking": ["clickjacking", "ui redress"],
        "HTML Injection": ["html injection", "cross-site scripting"],
        "XML External Entity (XXE) Attacks": ["xxe", "xml external entity"],
        "Insecure Deserialization": ["deserialization", "object deserialization"],
        "Directory Traversal (Path Traversal)": ["directory traversal", "path traversal"],
        "Business Logic Vulnerabilities": ["business logic", "flaws", "vulnerabilities"],
        "Information Disclosure": ["information disclosure", "data leakage", "exposed data"],
        "Subdomain Takeover": ["subdomain takeover", "dangling dns"],
        "Cookie Security Issues": ["cookie security", "session hijacking", "secure cookie", "httponly"],
        "Web Shells": ["web shell", "backdoor"],
        "Race Conditions": ["race condition", "concurrency"],
        "Server-Side Template Injection (SSTI)": ["ssti", "server-side template injection"],
        "Web Cache Poisoning": ["web cache poisoning", "cache pollution"],
        "HTTP Response Splitting": ["http response splitting", "header injection"],
        "Mobile Web Security Risks": ["mobile web security", "app security"]
    };

    riskFeedbackContainer.innerHTML = '';
    let foundRisks = false;

    for (const keyword of riskKeywords) {
        if (terms.toLowerCase().includes(keyword.toLowerCase())) {
            const riskDetail = document.createElement('div');
            riskDetail.textContent = `Potential Risk Found: "${keyword}"`;
            riskFeedbackContainer.appendChild(riskDetail);
            foundRisks = true;
        }
    }

    if (!foundRisks) {
        riskFeedbackContainer.textContent = 'No specific high-risk terms immediately identified.';
    }
}

// --- Analyze Cookies and Send SMS Report ---
checkButton.addEventListener('click', () => {
    const phoneNumber = phoneNumberInput.value;
    if (!phoneNumber) {
        alert('Please enter a phone number to receive the report.');
        return;
    }

    analysisFeedback.textContent = 'Analyzing cookies...';
    checkButton.disabled = true; // Disable button during analysis
    cookieRisksDisplay.innerHTML = ''; // Clear previous risks

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const currentTabId = tabs[0].id;
        const currentUrl = tabs[0].url;

        chrome.cookies.getAll({ url: currentUrl }, (cookies) => {
            displayCookies(cookies);

            // Basic cookie risk analysis directly in the extension
            const foundCookieRisks = analyzeLocalCookies(cookies);
            displayCookieRisks(foundCookieRisks);

            // Prepare the SMS message content
            let smsMessage = `Cookie Risk Report for ${currentUrl}:\n`;
            if (cookies.length > 0) {
                smsMessage += `Found ${cookies.length} cookies.\n`;
                if (foundCookieRisks.length > 0) {
                    smsMessage += `Identified ${foundCookieRisks.length} potential cookie risks.\n`;
                    // You could include a summary of the risks here if needed
                } else {
                    smsMessage += 'No immediate cookie risks detected.\n';
                }
            } else {
                smsMessage += 'No cookies found.\n';
            }
            smsMessage += 'For a detailed report, check the extension popup.';

            // Send SMS using Africa's Talking API
            fetch(smsUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'apikey': apiKey
                },
                body: `username=${encodeURIComponent(africastalkingUsername)}&to=${encodeURIComponent(phoneNumber)}&message=${encodeURIComponent(smsMessage)}`
            })
            .then(response => response.json())
            .then(data => {
                console.log('Africa\'s Talking SMS Response:', data);
                if (data.SMSMessageData && data.SMSMessageData.Recipients && data.SMSMessageData.Recipients[0].status === 'Success') {
                    analysisFeedback.textContent = 'Analysis complete. SMS report sent successfully!';
                } else {
                    analysisFeedback.textContent = 'Analysis complete. Failed to send SMS report. See console for details.';
                }
            })
            .catch(error => {
                console.error('Error sending SMS:', error);
                analysisFeedback.textContent = 'Analysis complete. Failed to send SMS report. Please check your connection and Africa\'s Talking setup.';
            })
            .finally(() => {
                checkButton.disabled = false; // Re-enable button
            });

            if (blockCookiesCheckbox.checked) {
                cookies.forEach(cookie => {
                    chrome.cookies.remove({ url: currentUrl, name: cookie.name }, (removedCookie) => {
                        if (removedCookie) {
                            console.log(`Blocked cookie on demand: ${removedCookie.name}`);
                        }
                    });
                });
                if (cookies.length > 0) {
                    alert('Current site cookies have been blocked.');
                    cookieInfoContainer.textContent = 'Current site cookies have been blocked.';
                } else {
                    cookieInfoContainer.textContent = 'No cookies found to block on this site.';
                }
            }
        });
    });
});

function displayCookies(cookies) {
    cookieInfoContainer.innerHTML = '<strong>Cookies found on this site:</strong><br>';
    if (cookies.length === 0) {
        cookieInfoContainer.textContent += 'No cookies found.';
        return;
    }
    cookies.forEach(cookie => {
        const cookieDiv = document.createElement('div');
        cookieDiv.textContent = `${cookie.name}=${cookie.value}`;
        cookieInfoContainer.appendChild(cookieDiv);
    });
}

function analyzeLocalCookies(cookies) {
    const risks = [];
    for (const cookie of cookies) {
        if (!cookie.secure) {
            risks.push({ name: cookie.name, description: 'Not marked as Secure (sent over HTTP)' });
        }
        if (!cookie.httpOnly) {
            risks.push({ name: cookie.name, description: 'Not marked as HttpOnly (accessible by JavaScript)' });
        }
        if (!cookie.sameSite || cookie.sameSite === 'none') {
            risks.push({ name: cookie.name, description: 'Missing or "None" SameSite attribute (potential CSRF risk)' });
        }
        // Add more basic client-side checks here if needed
    }
    return risks;
}

function displayCookieRisks(risks) {
    cookieRisksDisplay.innerHTML = '<strong>Potential Cookie Risks:</strong><br>';
    if (risks.length === 0) {
        cookieRisksDisplay.textContent += 'No immediate high-risk cookie attributes detected.';
        return;
    }
    const riskList = document.createElement('ul');
    risks.forEach(risk => {
        const listItem = document.createElement('li');
        listItem.textContent = `${risk.name}: ${risk.description}`;
        riskList.appendChild(listItem);
    });
    cookieRisksDisplay.appendChild(riskList);
}
