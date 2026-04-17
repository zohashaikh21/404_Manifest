document.addEventListener('DOMContentLoaded', () => {

  /* ===================== TRUSTED CONTACTS ===================== */
  function loadContacts() {
    chrome.storage.local.get(['ps_contacts'], (res) => {
      renderContacts(res.ps_contacts || []);
    });
  }

  function renderContacts(contacts) {
    const list = document.getElementById('contacts-list');
    list.innerHTML = '';

    if (contacts.length === 0) {
      list.innerHTML = '<p class="contacts-empty">No trusted contacts added yet.</p>';
      return;
    }

    contacts.forEach((email, idx) => {
      const chip = document.createElement('div');
      chip.className = 'contact-chip';
      chip.innerHTML = `
        <span class="chip-email">${email}</span>
        <button class="chip-remove" data-idx="${idx}" title="Remove">×</button>
      `;
      list.appendChild(chip);
    });

    list.querySelectorAll('.chip-remove').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.idx);
        chrome.storage.local.get(['ps_contacts'], (res) => {
          const contacts = res.ps_contacts || [];
          contacts.splice(idx, 1);
          chrome.storage.local.set({ ps_contacts: contacts }, loadContacts);
        });
      });
    });
  }

  loadContacts();

  document.getElementById('add-contact-btn').addEventListener('click', addContact);
  document.getElementById('contact-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addContact();
  });

  function addContact() {
    const input = document.getElementById('contact-input');
    const email = input.value.trim().toLowerCase();

    if (!email || !email.includes('@') || !email.includes('.')) {
      input.classList.add('input-error');
      setTimeout(() => input.classList.remove('input-error'), 1000);
      return;
    }

    chrome.storage.local.get(['ps_contacts'], (res) => {
      const contacts = res.ps_contacts || [];
      if (!contacts.includes(email)) {
        contacts.push(email);
        chrome.storage.local.set({ ps_contacts: contacts }, () => {
          input.value = '';
          loadContacts();
        });
      } else {
        input.classList.add('input-error');
        setTimeout(() => input.classList.remove('input-error'), 1000);
      }
    });
  }

  /* ===================== FEATURE TOGGLES ===================== */
  const TOGGLE_MAP = {
    'toggle-sort':      'feat_sort',
    'toggle-link':      'feat_link',
    'toggle-highlight': 'feat_highlight'
  };

  chrome.storage.local.get(Object.values(TOGGLE_MAP), (res) => {
    Object.entries(TOGGLE_MAP).forEach(([id, key]) => {
      const el = document.getElementById(id);
      if (el) el.checked = res[key] !== false;
    });
  });

  Object.entries(TOGGLE_MAP).forEach(([id, key]) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('change', () => {
        chrome.storage.local.set({ [key]: el.checked });
      });
    }
  });

  /* ===================== TOP PRIORITY ===================== */
  const selectNode = document.getElementById('top-category');
  const msgNode    = document.getElementById('msg');
  const saveBtn    = document.getElementById('save-btn');

  chrome.storage.local.get(['top_category'], (res) => {
    if (res.top_category) selectNode.value = res.top_category;
  });

  saveBtn.addEventListener('click', () => {
    chrome.storage.local.set({ top_category: selectNode.value }, () => {
      msgNode.style.display = 'block';
      setTimeout(() => { msgNode.style.display = 'none'; }, 2000);
    });
  });

});
