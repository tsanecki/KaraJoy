(function (root) {
  const MAX = 256,
    MAX_AVATAR = 3_000_000;
  const text = (v, n = 100) =>
    typeof v === "string" ? v.trim().slice(0, n) : "";
  function profile(v = {}) {
    return {
      id: text(v.id, 80) || cryptoId(),
      name: text(v.name),
      avatar: validAvatar(v.avatar) ? v.avatar : "",
      songs: Number.isInteger(v.songs) && v.songs >= 0 ? v.songs : 0,
    };
  }
  function cryptoId() {
    return (
      "singer-" + Math.random().toString(36).slice(2) + Date.now().toString(36)
    );
  }
  function validAvatar(v) {
    return (
      typeof v === "string" &&
      v.length <= MAX_AVATAR &&
      /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v)
    );
  }
  function list(raw) {
    const seen = new Set(),
      names = new Set();
    return (Array.isArray(raw) ? raw : [])
      .slice(0, MAX)
      .map(profile)
      .filter((x) => {
        const name = x.name.toLocaleLowerCase();
        return (
          x.name &&
          !seen.has(x.id) &&
          !names.has(name) &&
          (seen.add(x.id), names.add(name), true)
        );
      });
  }
  function ranked(raw) {
    return list(raw)
      .slice()
      .sort(
        (a, b) =>
          b.songs - a.songs ||
          a.name.localeCompare(b.name, "pl", { sensitivity: "base" }),
      )
      .map((x, i) => ({ ...x, rank: i + 1 }));
  }
  function find(raw, id) {
    return list(raw).find((x) => x.id === id) || null;
  }
  function rank(raw, id) {
    return ranked(raw).find((x) => x.id === id)?.rank || null;
  }
  const api = { MAX_AVATAR, profile, list, ranked, find, rank, validAvatar };
  if (typeof module !== "undefined") module.exports = api;
  else root.KaraSingers = api;
})(globalThis);
