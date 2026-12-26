const form = document.querySelector("#projectForm");
const projectList = document.querySelector("#projectList");
const recordCount = document.querySelector("#recordCount");
const locationUrl = document.querySelector("#locationUrl");
const locationHint = document.querySelector("#locationHint");
const toast = document.querySelector("#toast");
const storageKey = "projectLocations";
const supabaseUrl = "https://inscougnwtpzxplswjpy.supabase.co";
const supabaseKey = "sb_publishable_hkEC-XeXE-piJq1GTeWVfQ_ZCijPTtg";

let projects = JSON.parse(localStorage.getItem(storageKey) || "[]");
let editingIndex = null;

async function supabaseRequest(path, options = {}) {
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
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

    if (!cloudProjects.length && localProjects.length) {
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

  if (!projects.length) {
    projectList.innerHTML = '<div class="empty">لا توجد مواقع محفوظة بعد.<br />أدخل بيانات المشروع وحدد الموقع للبدء.</div>';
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
        <button type="button" data-edit="${index}">تعديل</button>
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

function escapeHtmlAttribute(value) {
  return escapeHtml(value).replaceAll("'", "&#39;");
}

document.querySelector("#exportViewButton").addEventListener("click", () => {
  if (!projects.length) {
    showToast("لا توجد مواقع لإنشاء النسخة");
    return;
  }

  const viewProjects = projects.map((project) => ({
    name: project.name,
    number: project.number,
    city: project.city,
    url: project.url
  }));

  const safeJson = JSON.stringify(viewProjects).replaceAll("<", "\\u003c");
  const viewHtml = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>الريف للاستشارات الهندسية - مواقع المشاريع</title>
  <style>
    *{box-sizing:border-box} body{margin:0;background:#f4f6f8;color:#172033;font-family:Arial,Tahoma,sans-serif}
    main{width:min(760px,calc(100% - 24px));margin:auto;padding:24px 0}
    h1{font-size:24px;margin:0 0 6px} .notice{margin:0 0 18px;color:#68738a}
    .view-header{margin-bottom:18px}.view-header p{margin:0;font-size:16px;font-weight:bold;color:#68738a}
    .view-header h1{margin:5px 0 0;font-size:24px}
    .item{background:#fff;border:1px solid #dde3ea;border-radius:12px;padding:16px;margin-bottom:10px}
    h2{font-size:16px;margin:0 0 5px} p{margin:0 0 12px;color:#68738a;font-size:14px}
    a{display:inline-block;text-decoration:none;background:#1f6f78;color:#fff;border-radius:8px;padding:10px 14px;font-weight:bold}
  </style>
</head>
<body>
  <main>
    <div class="view-header">
      <p>الريف للاستشارات الهندسية</p>
      <h1>مواقع المشاريع</h1>
    </div>
    <div id="list"></div>
  </main>
  <script>
    const projects = ${safeJson};
    const list = document.querySelector("#list");
    list.innerHTML = projects.map((project) => {
      const name = String(project.name).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
      const number = String(project.number).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
      const city = String(project.city).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
      const url = String(project.url).replaceAll('"',"&quot;").replaceAll("'","&#39;");
      return '<article class="item"><h2>'+name+'</h2><p>'+number+' · '+city+'</p><a href="'+url+'" target="_blank" rel="noopener noreferrer">فتح في خرائط جوجل</a></article>';
    }).join("");
  </script>
</body>
</html>`;

  const blob = new Blob([viewHtml], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "مواقع-المشروعات-للمشاهدة.html";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("تم إنشاء نسخة مشاهدة للمدير");
});

document.querySelector("#themeButton").addEventListener("click", () => {
  document.documentElement.classList.toggle("dark");
  localStorage.setItem("projectLocationsTheme", document.documentElement.classList.contains("dark") ? "dark" : "light");
});

if (localStorage.getItem("projectLocationsTheme") === "dark") {
  document.documentElement.classList.add("dark");
}

loadCloudProjects();
