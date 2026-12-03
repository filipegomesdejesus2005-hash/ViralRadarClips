const authModal = document.getElementById('auth-modal');
const closeAuthModalBtn = document.getElementById('close-auth-modal');
const landingAlert = document.getElementById('landing-alert');

const heroQuickForm = document.getElementById('hero-quick-form');
const heroPlatform = document.getElementById('hero-platform');
const heroChannelInput = document.getElementById('hero-channel-input');

const modalQuickForm = document.getElementById('modal-quick-login-form');
const modalPlatformSelect = document.getElementById('modal-platform-select');
const modalChannelInput = document.getElementById('modal-channel-input');
const modalQuickSubmit = document.getElementById('modal-quick-submit');

function showLandingAlert(message) {
  if (!landingAlert) return;
  landingAlert.textContent = message;
  landingAlert.classList.remove('hidden');
}

function openAuthModal(prefillChannel = '', prefillPlatform = 'kick') {
  if (!authModal) return;
  if (modalChannelInput && prefillChannel) {
    modalChannelInput.value = prefillChannel;
  }
  if (modalPlatformSelect && prefillPlatform) {
    modalPlatformSelect.value = prefillPlatform;
  }
  authModal.classList.remove('hidden');
}

function closeAuthModal() {
  if (!authModal) return;
  authModal.classList.add('hidden');
}

document.querySelectorAll('[data-open-auth]').forEach((btn) => {
  btn.addEventListener('click', () => {
    openAuthModal(heroChannelInput?.value.trim() || '', heroPlatform?.value || 'kick');
  });
});

if (closeAuthModalBtn) {
  closeAuthModalBtn.addEventListener('click', closeAuthModal);
}

if (authModal) {
  authModal.addEventListener('click', (e) => {
    if (e.target === authModal) closeAuthModal();
  });
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && authModal && !authModal.classList.contains('hidden')) {
    closeAuthModal();
  }
});

async function executeQuickLogin(username, platform) {
  const res = await fetch('/api/auth/quick-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, platform })
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Falha ao iniciar sessão.');
  }
  window.location.href = data.redirectTo || '/dashboard';
}

if (heroQuickForm) {
  heroQuickForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const channel = heroChannelInput?.value.trim() || '';
    const platform = heroPlatform?.value || 'kick';

    if (channel) {
      const btn = heroQuickForm.querySelector('.btn-hero-submit');
      const prev = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Entrando no Radar...';
      try {
        await executeQuickLogin(channel, platform);
      } catch (err) {
        showLandingAlert(`❌ ${err.message}`);
        btn.disabled = false;
        btn.textContent = prev;
      }
      return;
    }

    openAuthModal('', platform);
  });
}

if (modalQuickForm) {
  modalQuickForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const channel = modalChannelInput?.value.trim() || '';
    const platform = modalPlatformSelect?.value || 'kick';

    const prev = modalQuickSubmit.textContent;
    modalQuickSubmit.disabled = true;
    modalQuickSubmit.textContent = 'Acessando painel...';

    try {
      await executeQuickLogin(channel, platform);
    } catch (err) {
      showLandingAlert(`❌ ${err.message}`);
      modalQuickSubmit.disabled = false;
      modalQuickSubmit.textContent = prev;
    }
  });
}

(async function checkErrorsAndSession() {
  const params = new URLSearchParams(window.location.search);

  if (params.get('kick_auth_error') === 'not_configured') {
    showLandingAlert('⚠️ OAuth da Kick não configurado. Você ainda pode entrar usando Twitch ou o acesso rápido!');
  } else if (params.has('kick_auth_error')) {
    showLandingAlert(`❌ Erro ao conectar com a Kick (${params.get('kick_auth_error')}). Tente novamente.`);
  } else if (params.has('auth_error')) {
    showLandingAlert(`❌ Erro ao conectar com a Twitch (${params.get('auth_error')}). Tente novamente.`);
  }

  try {
    const res = await fetch('/api/auth/status');
    const data = await res.json();
    if (data.authenticated) {
      document.querySelectorAll('[data-open-auth="start"], [data-open-auth="cta"]').forEach((btn) => {
        btn.textContent = 'Ir para o Dashboard ↗';
        btn.addEventListener('click', (e) => {
          e.stopImmediatePropagation();
          window.location.href = '/dashboard';
        }, { capture: true });
      });
    }
  } catch {
    // Ignore status check failures on landing
  }
})();
