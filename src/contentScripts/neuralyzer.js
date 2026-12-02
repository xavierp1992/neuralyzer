import './neuralyzer.css';
import {
  CREDENTIAL_KEYS,
  existsDomWithText,
  isSingpassDomain,
  KIOSK_PREVIOUS_URL_KEY,
  OPTION_KEYS,
} from '../constants';
import { createDot } from './dot';
import { subscribeStatus } from './status';
import { createNavigateButton } from './button';

function hideMatchingElement(selector) {
  const element = document.querySelector(selector);

  if (!element) {
    return false;
  }

  element.style.display = 'none';
  element.setAttribute('aria-hidden', 'true');
  return true;
}

function setupElementHider(selector) {
  const applyHide = () => hideMatchingElement(selector);

  applyHide();

  const observer = new MutationObserver(() => {
    applyHide();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
}

function buildHideElementRules(urls, selectors) {
  if (!urls.length || !selectors.length) {
    return [];
  }

  if (urls.length === 1) {
    return selectors.map((selector) => ({ url: urls[0], selector }));
  }

  if (selectors.length === 1) {
    return urls.map((url) => ({ url, selector: selectors[0] }));
  }

  if (urls.length === selectors.length) {
    return urls.map((url, index) => ({
      url,
      selector: selectors[index],
    }));
  }

  return urls.flatMap((url) =>
    selectors.map((selector) => ({
      url,
      selector,
    }))
  );
}

chrome.storage.sync.get(OPTION_KEYS, function (options) {
  document.body.appendChild(createDot(options.url));
  const domain = options.url.substring(
    options.url.indexOf('https://') + 8,
    options.url.lastIndexOf('/')
  );
  const adminDomain = `https://${domain}/admin`;
  if (
    window.location.host === domain &&
    !window.location.href.startsWith(adminDomain)
  ) {
    if (options.kioskName) {
      const kioskName = localStorage.getItem('kioskName');
      if (kioskName === null || kioskName !== options.kioskName) {
        localStorage.setItem('kioskName', options.kioskName);
        window.location.reload();
      }
    }
    if (options.statusUrl) {
      subscribeStatus(options);
    }
    setInterval(function () {
      const today = new Date().getHours();
      if (today >= 0 && today <= 7) {
        console.log('session to be cleared, redirecting in progress...');
        window.location.href = options.url;
      }
    }, 3600000);
  }
});

chrome.storage.sync.get(
  { hideElementUrls: [], hideElementSelectors: [] },
  ({ hideElementUrls, hideElementSelectors }) => {
    const currentUrl = window.location.href;
    const hideRules = buildHideElementRules(
      hideElementUrls,
      hideElementSelectors
    );

    hideRules
      .filter(({ url }) => currentUrl.includes(url))
      .forEach(({ selector }) => {
        setupElementHider(selector);
      });
  }
);

chrome.storage.sync.get([KIOSK_PREVIOUS_URL_KEY], function (value) {
  const currentURl = window.location.origin;
  const isSingpass = isSingpassDomain(currentURl);

  if (!isSingpass) {
    return;
  }

  const navigateUrl = value?.previousStepUrl;

  function tryAddButton() {
    if (!document.body) {
      return false;
    }
    const button = document.getElementById('neuralyzerNavigateBtn');
    const isSingpassFirstPage = existsDomWithText('Use password');

    if (isSingpassFirstPage) {
      if (!button) {
        document.body.appendChild(createNavigateButton(navigateUrl));
      }
      return true;
    } else {
      if (button) {
        button.remove();
      }
      return false;
    }
  }

  const observer = new MutationObserver(() => {
    tryAddButton();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  window.addEventListener('click', () => tryAddButton());
  window.addEventListener('touchstart', () => tryAddButton(), {
    passive: true,
  });

  tryAddButton();
});

function setInputValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value'
  )?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

chrome.storage.local.get(CREDENTIAL_KEYS, (config) => {
  if (!config.loginUrl || !config.username || !config.password) {
    return;
  }

  let loginUrl;
  try {
    loginUrl = new URL(config.loginUrl);
  } catch (error) {
    return;
  }

  if (
    window.location.origin !== loginUrl.origin ||
    !window.location.pathname.startsWith(loginUrl.pathname)
  ) {
    return;
  }

  let attempts = 0;
  const attemptLogin = () => {
    if (attempts++ >= 50) {
      observer.disconnect();
      return false;
    }

    try {
      const usernameInput = document.querySelector(config.usernameSelector);
      const passwordInput = document.querySelector(config.passwordSelector);
      if (!usernameInput || !passwordInput) {
        return false;
      }

      if (usernameInput.value !== config.username) {
        setInputValue(usernameInput, config.username);
      }
      if (passwordInput.value !== config.password) {
        setInputValue(passwordInput, config.password);
      }

      if (config.submitSelector) {
        const submit = document.querySelector(config.submitSelector);
        if (submit instanceof HTMLElement) {
          submit.click();
        }
      } else {
        passwordInput.form?.requestSubmit();
      }

      observer.disconnect();
      return true;
    } catch (error) {
      console.error('Automatic login configuration is invalid:', error);
      observer.disconnect();
      return false;
    }
  };

  const observer = new MutationObserver(attemptLogin);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  attemptLogin();
});
