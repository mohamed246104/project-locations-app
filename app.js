const form = document.querySelector("#projectForm");
const projectList = document.querySelector("#projectList");
const recordCount = document.querySelector("#recordCount");
const locationUrl = document.querySelector("#locationUrl");
const locationHint = document.querySelector("#locationHint");
const toast = document.querySelector("#toast");
const storageKey = "projectLocations";
const sessionKey = "projectLocationsAuth";
const supabaseUrl = "https://inscougnwtpzxplswjpy.supabase.co";
const supabaseKey = "sb_publishable_hkEC-XeXE-piJq1GTeWVfQ_ZCijPTtg";

let projects = JSON.parse(localStorage.getItem(storageKey) || "[]");
let editingIndex = null;
let authSession = JSON.parse(localStorage.getItem(sessionKey) || "null");
let userRole = null;

async function authRequest(path, body) {
  const response = await fetch(`${supabaseUrl}/auth/v1/${path}`, {
    method: "POST",
    headers: { apikey: supabaseKey, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.msg || result.message || result.error_description || "تعذر تسجيل الدخول");
  return result;
}

async function refreshSession() {
  if (!authSession?.refresh_token) return false;
  try {
    const result = await authRequest("token?grant_type=refresh_token", {
      refresh_token: authSession.refresh_token
    });
    authSession = { ...result, expires_at: Math.floor(Date.now() / 1000) + result.expires_in };
    localStorage.setItem(sessionKey, JSON.stringify(authSession));
    return true;
  } catch (error) {
    console.error(error);
    clearSession();
    return false;
  }
}

function clearSession() {
  authSession = null;
  userRole = null;
  localStorage.removeItem(sessionKey);
  document.querySelector("#appShell").hidden = true;
  document.querySelector("#authPanel").hidden = false;
}

async function loadAuthorizedApp() {
  if (!authSession?.access_token) return false;

  if (authSession.expires_at && authSession.expires_at * 1000 < Date.now() + 30000) {
    const refreshed = await refreshSession();
    if (!refreshed) return false;
  }

  try {
    const access = await supabaseRequest(`app_access?select=role&user_id=eq.${encodeURIComponent(authSession.user.id)}`);
    if (!access.length || access[0].role !== "admin") {
      clearSession();
      document.querySelector("#loginMessage").textContent = "هذا الحساب غير مفعّل للوصول. تواصل مع مسؤول النظام.";
      return false;
    }

    userRole = access[0].role;
    document.querySelector("#authPanel").hidden = true;
    document.querySelector("#appShell").hidden = false;
    document.querySelector("#formCard").hidden = userRole !== "admin";
    document.querySelector("#roleBadge").textContent = "حسابي";
    await loadCloudProjects();
    if (!window.cloudRefreshTimer) {
      window.cloudRefreshTimer = window.setInterval(() => {
        if (authSession?.access_token && userRole && document.visibilityState === "visible") {
          loadCloudProjects();
        }
      }, 15000);
    }
    return true;
  } catch (error) {
    console.error(error);
    document.querySelector("#loginMessage").textContent = "تعذر التحقق من صلاحية الحساب. تأكد من إعداد قاعدة البيانات.";
    return false;
  }
}

async function supabaseRequest(path, options = {}) {
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${authSession?.access_token || supabaseKey}`,
      "Content-Type": "application/json",
      ...options.headers
    }
  });

  if (!response.ok) {
    throw new Error(await response.text());
  }

  if (response.status === 204) return null;
  return response.json();
}

async function loadCloudProjects() {
  const localProjects = JSON.parse(localStorage.getItem(storageKey) || "[]");

  try {
    const cloudProjects = await supabaseRequest("project_locations?select=*&order=created_at.desc");

    if (!cloudProjects.length && localProjects.length && userRole === "admin") {
      for (const project of [...localProjects].reverse()) {
        await supabaseRequest("project_locations", {
          method: "POST",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({
            name: project.name,
            number: project.number,
            city: project.city,
            url: project.url,
            coordinates: project.coordinates || ""
          })
        });
      }

      projects = await supabaseRequest("project_locations?select=*&order=created_at.desc");
    } else {
      projects = cloudProjects;
    }

    localStorage.setItem(storageKey, JSON.stringify(projects));
  } catch (error) {
    console.error(error);
    projects = [];
    showToast("تعذر الاتصال بقاعدة البيانات السحابية");
  }

  render();
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 2200);
}

function normalizeGoogleMapsUrl(value) {
  const trimmed = value.trim();
  if (!trimmed) return "";

  try {
    const url = new URL(trimmed);
    if (url.hostname.includes("google.") || url.hostname.includes("google")) {
      return url.href;
    }
  } catch (_) {}

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmed)}`;
}

function coordinatesFromUrl(value) {
  try {
    const url = new URL(value);
    const query = url.searchParams.get("query");
    if (query && /^-?\d+(?:\.\d+)?,\s*-?\d+(?:\.\d+)?$/.test(query)) {
      return query;
    }

    const coordinateMatch = value.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (coordinateMatch) return `${coordinateMatch[1]},${coordinateMatch[2]}`;

    const placeMatch = value.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    if (placeMatch) return `${placeMatch[1]},${placeMatch[2]}`;
  } catch (_) {}

  return "";
}

function render() {
  recordCount.textContent = `${projects.length} ${projects.length === 1 ? "موقع" : "مواقع"}`;
  const canEdit = userRole === "admin";

  if (!projects.length) {
    projectList.innerHTML = `<div class="empty">لا توجد مواقع محفوظة بعد.${canEdit ? "<br />أضف موقعًا للبدء." : ""}</div>`;
    return;
  }

  projectList.innerHTML = projects.map((project, index) => `
    <article class="project-item">
      <div class="project-main">
        <div class="project-info">
          <h3>${escapeHtml(project.name)}</h3>
          <p>${escapeHtml(project.number)} · ${escapeHtml(project.city)}</p>
        </div>
      </div>
      <div class="project-actions">
        <a href="${escapeAttribute(project.url)}" target="_blank" rel="noopener noreferrer">فتح في الخرائط</a>
        <button type="button" data-copy="${index}">نسخ الرابط</button>
        <button type="button" data-share="${index}">مشاركة</button>
        ${canEdit ? `<button type="button" data-edit="${index}">تعديل</button>` : ""}
      </div>
    </article>
  `).join("");
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("'", "&#39;");
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (_) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
}

function resetEditMode() {
  editingIndex = null;
  form.reset();
  document.querySelector("#submitButton").textContent = "حفظ الموقع";
  document.querySelector("#cancelEditButton").hidden = true;
  document.querySelector("#projectName").focus();
  coordinatesPanel.hidden = true;
  latitudeInput.value = "";
  longitudeInput.value = "";
}

function startEdit(index) {
  const project = projects[index];
  editingIndex = index;
  document.querySelector("#projectName").value = project.name;
  document.querySelector("#projectNumber").value = project.number;
  document.querySelector("#city").value = project.city;
  locationUrl.value = project.url;
  document.querySelector("#submitButton").textContent = "حفظ التعديل";
  document.querySelector("#cancelEditButton").hidden = false;
  document.querySelector("#projectName").focus();
  locationHint.textContent = "أنت تعدل بيانات الموقع المحفوظ.";

  const coordinates = project.coordinates || coordinatesFromUrl(project.url);
  if (coordinates) {
    const [latitude, longitude] = coordinates.split(",").map((value) => value.trim());
    latitudeInput.value = latitude;
    longitudeInput.value = longitude;
    coordinatesPanel.hidden = false;
  }
}

document.querySelector("#openMapsButton").addEventListener("click", () => {
  const city = document.querySelector("#city").value.trim();
  const name = document.querySelector("#projectName").value.trim();
  const query = [name, city].filter(Boolean).join(" ");
  const url = query
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
    : "https://www.google.com/maps";
  window.open(url, "_blank", "noopener,noreferrer");
  locationHint.textContent = "افتح الموقع في الخريطة، ثم انسخ رابط المشاركة والصقه هنا.";
});

const coordinatesPanel = document.querySelector("#coordinatesPanel");
const latitudeInput = document.querySelector("#latitude");
const longitudeInput = document.querySelector("#longitude");

document.querySelector("#applyCoordinatesButton").addEventListener("click", () => {
  const latitude = latitudeInput.value.trim();
  const longitude = longitudeInput.value.trim();
  const latitudeNumber = Number(latitude);
  const longitudeNumber = Number(longitude);

  if (!latitude || !longitude || !Number.isFinite(latitudeNumber) || !Number.isFinite(longitudeNumber)
    || latitudeNumber < -90 || latitudeNumber > 90 || longitudeNumber < -180 || longitudeNumber > 180) {
    showToast("أدخل إحداثيات صحيحة");
    return;
  }

  locationUrl.value = `https://www.google.com/maps/search/?api=1&query=${latitudeNumber},${longitudeNumber}`;
  locationHint.textContent = `الإحداثيات المحددة: ${latitudeNumber}, ${longitudeNumber}`;
  showToast("تم تطبيق الإحداثيات");
});

locationUrl.addEventListener("change", () => {
  const coordinates = coordinatesFromUrl(locationUrl.value);
  if (!coordinates) return;

  const [latitude, longitude] = coordinates.split(",").map((value) => value.trim());
  latitudeInput.value = latitude;
  longitudeInput.value = longitude;
  coordinatesPanel.hidden = false;
  locationHint.textContent = "راجع الإحداثيات الظاهرة ثم اضغط تطبيق الإحداثيات.";
});

document.querySelector("#locateButton").addEventListener("click", () => {
  if (!navigator.geolocation) {
    showToast("تحديد الموقع غير مدعوم في هذا المتصفح");
    return;
  }

  locationHint.textContent = "جارٍ تحديد الموقع...";
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      locationUrl.value = `https://www.google.com/maps/search/?api=1&query=${coords.latitude},${coords.longitude}`;
      latitudeInput.value = coords.latitude.toFixed(6);
      longitudeInput.value = coords.longitude.toFixed(6);
      coordinatesPanel.hidden = false;
      locationHint.textContent = `تم تحديد موقع تقريبي بدقة ${Math.round(coords.accuracy)} متر. راجع الإحداثيات من الخريطة قبل الحفظ.`;
      showToast("تم تحديد الموقع");
    },
    (error) => {
      const message = error.code === 1
        ? "يرجى السماح للموقع بالوصول إلى موقعك"
        : "تعذر تحديد الموقع الحالي";
      locationHint.textContent = message;
      showToast(message);
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const data = new FormData(form);
  const name = data.get("projectName").trim();
  const number = data.get("projectNumber").trim();
  const city = data.get("city").trim();
  const url = normalizeGoogleMapsUrl(data.get("locationUrl"));

  if (!name || !number || !city || !url) {
    showToast("يرجى تعبئة جميع الحقول");
    return;
  }

  const wasEditing = editingIndex !== null;
  const coordinates = coordinatesFromUrl(url);

  try {
    if (wasEditing) {
      const project = projects[editingIndex];
      await supabaseRequest(`project_locations?id=eq.${encodeURIComponent(project.id)}&select=*`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          name,
          number,
          city,
          url,
          coordinates,
          updated_at: new Date().toISOString()
        })
      });
    } else {
      await supabaseRequest("project_locations", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ name, number, city, url, coordinates })
      });
    }

    await loadCloudProjects();
    resetEditMode();
    locationHint.textContent = "يمكنك لصق رابط مشاركة الموقع أو تحديد الموقع الحالي.";
    showToast(wasEditing ? "تم تعديل الموقع" : "تم حفظ الموقع");
  } catch (error) {
    console.error(error);
    showToast("تعذر حفظ التعديل في قاعدة البيانات");
  }
});

projectList.addEventListener("click", async (event) => {
  const copyButton = event.target.closest("[data-copy]");
  const shareButton = event.target.closest("[data-share]");
  const editButton = event.target.closest("[data-edit]");

  if (editButton) {
    startEdit(Number(editButton.dataset.edit));
  }

  if (copyButton) {
    const project = projects[Number(copyButton.dataset.copy)];
    await copyText(project.url);
    showToast("تم نسخ الرابط");
  }

  if (shareButton) {
    const project = projects[Number(shareButton.dataset.share)];
    const shareData = {
      title: `${project.name} - ${project.number}`,
      text: `مشروع: ${project.name}\nالرقم: ${project.number}\nالمدينة: ${project.city}`,
      url: project.url
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        showToast("تمت المشاركة");
      } catch (error) {
        if (error.name !== "AbortError") showToast("تعذر فتح قائمة المشاركة");
      }
    } else {
      await copyText(`${shareData.text}\n${shareData.url}`);
      showToast("تم نسخ تفاصيل الموقع للمشاركة");
    }
  }

});

document.querySelector("#cancelEditButton").addEventListener("click", () => {
  resetEditMode();
  locationHint.textContent = "يمكنك لصق رابط مشاركة الموقع أو تحديد الموقع الحالي.";
  showToast("تم إلغاء التعديل");
});

document.querySelector("#exportPdfButton").addEventListener("click", () => {
  if (!projects.length) {
    showToast("لا توجد مواقع لتصديرها");
    return;
  }

  const previousTitle = document.title;
  document.title = "قائمة مواقع المشاريع";
  window.print();
  document.title = previousTitle;
});

document.querySelector("#loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const message = document.querySelector("#loginMessage");
  message.textContent = "جارٍ تسجيل الدخول...";

  try {
    const result = await authRequest("token?grant_type=password", {
      email: data.get("email").trim(),
      password: data.get("password")
    });
    authSession = {
      ...result,
      expires_at: Math.floor(Date.now() / 1000) + result.expires_in
    };
    localStorage.setItem(sessionKey, JSON.stringify(authSession));
    message.textContent = "";
    const loaded = await loadAuthorizedApp();
    if (loaded) event.currentTarget.reset();
  } catch (error) {
    message.textContent = "تعذر تسجيل الدخول. تحقق من البريد وكلمة المرور.";
  }
});

document.querySelector("#signOutButton").addEventListener("click", () => {
  clearSession();
  document.querySelector("#loginMessage").textContent = "";
});

let installPrompt = null;
const installButton = document.querySelector("#installButton");

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  installButton.textContent = "تثبيت التطبيق";
});

installButton.addEventListener("click", async () => {
  if (!installPrompt) {
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
    window.alert(isIos
      ? "من قائمة المشاركة في Safari اختر «إضافة إلى الشاشة الرئيسية»."
      : "من قائمة المتصفح اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».");
    return;
  }

  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
});

window.addEventListener("appinstalled", () => {
  installPrompt = null;
  installButton.hidden = true;
});

window.addEventListener("focus", () => {
  if (authSession?.access_token && userRole) loadCloudProjects();
});

document.querySelector("#themeButton").addEventListener("click", () => {
  document.documentElement.classList.toggle("dark");
  localStorage.setItem("projectLocationsTheme", document.documentElement.classList.contains("dark") ? "dark" : "light");
});

if (localStorage.getItem("projectLocationsTheme") === "dark") {
  document.documentElement.classList.add("dark");
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => console.error("Service worker registration failed", error));
  });
}

if (authSession?.access_token) {
  loadAuthorizedApp();
} else {
  document.querySelector("#authPanel").hidden = false;
  document.querySelector("#appShell").hidden = true;
}
