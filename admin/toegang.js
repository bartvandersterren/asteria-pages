/* Haalt /api/stats op met de toegangscode van het dashboard (zelfde code en opslag als dashboard.html). */
async function haalStats(url) {
  var SLEUTEL = 'asteria_dashboard_secret';
  var code = localStorage.getItem(SLEUTEL);
  var vraag = 'Dashboard toegangscode:';
  for (;;) {
    if (!code) {
      code = prompt(vraag);
      if (!code) throw new Error('geen toegangscode ingevuld');
      localStorage.setItem(SLEUTEL, code);
    }
    var res = await fetch(url, { cache: 'no-store', headers: { Authorization: 'Bearer ' + code } });
    if (res.status !== 401) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }
    localStorage.removeItem(SLEUTEL);
    code = null;
    vraag = 'Toegangscode onjuist. Voer opnieuw in:';
  }
}
