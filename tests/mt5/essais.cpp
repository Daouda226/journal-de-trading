#include "simulateur.h"
#include <array>
#include <set>
#include <fstream>
void Afficher(); void Garder(); bool DansHoraires(); void Echanger(); void Controler(ulong); void Executer(string, string, bool, double); bool EnTest(); void Tester(); datetime HeureGmt(); bool MarcheOuvert(string); string Verifier(int, bool); string ToutBon(); double StopTest(int, bool); bool Lire(int, int, int, Tab<double> &);
void PreparerPhoto(string, string, string); void ContinuerPhoto(); void FinirPhoto(); void Photographier(long); void EnvoyerErreur(string); void Transmettre(string, Tab<char> &); bool LirePeriode(string, ENUM_TIMEFRAMES &);
double StopPlan(int, bool); bool PlaceLibre(string, ulong); string Pause(); bool EstOr(string); long Decalage();
bool LireA(int, int, int, int, Tab<double> &); double StopA(int, bool, int, double); bool HeureDuPlan(datetime); bool SansAnnonceA(string, datetime); string Signal(int, bool, int, int); bool PrendreImage(long, string, int, int, ENUM_ALIGN_MODE, Tab<char> &); 
struct Rejoue; void LancerRejeu(string, int); void FinirRejeu(); void ContinuerRejeu(); bool HistoriquePret(int); bool Ete(datetime); datetime DernierDimanche(int, int); long DecalagePasse(datetime); bool Rejouer(int); bool Denouer(Rejoue &, Tab<MqlRates> &, int, int, int, double, double); string Mesures(int, bool, int, int, double, double); void Classer(); void DemanderDeja(); void Patienter(int); bool OuvrirGraphique(int); bool EstCassure(Rejoue &, int); bool CalerEchelle(int, int, int); int Octets(Tab<char> &, int, int); bool CouperApres(Tab<char> &, int, Tab<char> &); bool FairePng(Tab<uchar> &, int, int, Tab<char> &); void EnvoyerRejoue(); string EtatRejeu();
#define pause pauseTxt // pause() existe déjà dans le système
#include "programme.inc"
int faits = 0;
bool FILE_EXISTE(const char *f) { FILE *x = fopen(f, "r"); if (x) fclose(x); return x; }
#define VRAI(x) do { faits++; if (!(x)) { std::cerr << "ECHEC ligne " << __LINE__ << " : " #x "\n  achat " << Verifier(0,true) << " vente " << Verifier(0,false) << " " << M::dernierRetour << "\n"; exit(1); } } while (0)
// Signal d'achat parfait ; miroir pour la vente
Symb signal(bool achat) {
  Symb x; double s = achat ? 1 : -1, m = 1.1;
  x.b4 = {{m - s * .001, m - s * .0008, m - s * .0006, m - s * .0004, m - s * .0002, m}, {m + .004}, {m - .004}}; x.r4 = {50 + s * 8}; x.c4 = {m + s * .003}; x.atr4 = {.002};
  for (int i = 0; i < 120; i++) { double e = i >= 114 && i < 119 ? .0004 : i == 119 ? .0012 : .002 + i % 7 * .0001; x.b30.mil.push_back(m); x.b30.haut.push_back(m + e); x.b30.bas.push_back(m - e); }
  x.c30 = {m, m + s * .0015}; x.r30 = {50 + s * 5}; x.atr = {.001, .0011}; x.o30 = {m}; x.h30 = std::vector<double>(6, m + .0003); x.l30 = std::vector<double>(6, m - .0003); if (achat) { x.h30[5] = m + .0016; x.l30[5] = m - .0001; } else { x.h30[5] = m + .0001; x.l30[5] = m - .0016; }
  return x;
}
void neuf(bool achat = true) { M::symboles.clear(); M::handles.clear(); M::positions.clear(); M::alertes.clear(); M::annonces = {{"USD", {M::maintenant + M::decalage + 86400, 3}}}; M::calendrier = M::algo = M::hedge = true; M::reel = M::refus = false; M::solde = 1000; M::maintenant = 1798624800; M::minStops = 0;
  M::symboles["EURUSD"] = signal(achat); calendrierVu = 0; resultats = ""; ArrayResize(aControler, 0); ArrayResize(suivis, 0); M::histoire.clear(); M::histoOk = true; pauseVue = 0; M::test = false; M::connecte = true; TestStop = 1; RisquePourcent = 2; GainMinimum = 2; AutoriserCompteReel = GardienActif = false; Symboles = "EURUSD"; VRAI(OnInit() == INIT_SUCCEEDED); }
// Marché au hasard, avec des périodes calmes et des tendances ; indicateurs calculés comme MT5
Symb marche(int n, unsigned graine, datetime fin) {
  Symb x; std::vector<MqlRates> r; double p = 1.1, tend = 0; auto h = [&] { graine = graine * 1103515245u + 12345u; return ((graine >> 8) & 0xffff) / 65536.0 - .5; };
  std::vector<datetime> ts; for (datetime t = fin - fin % 1800; (int)ts.size() < n + 1; t -= 1800) { int j = (t / 86400 + 4) % 7; if (j != 0 && j != 6) ts.push_back(t); } std::reverse(ts.begin(), ts.end());
  for (int i = 0; i <= n; i++) { if (i % 160 == 0) tend = h() * .00012; bool calme = i % 40 > 8 && i % 40 < 26; double v = calme ? .0002 : .0012, o = p; p += h() * v + tend + (i % 40 == 26 ? (tend > 0 ? .0011 : -.0011) : 0); double hi = std::max(o, p) + std::fabs(h()) * v * .3, lo = std::min(o, p) - std::fabs(h()) * v * .3; r.push_back({ts[i], o, hi, lo, p, 0, 12, 0}); }
  auto ind = [](std::vector<MqlRates> &b, Bande &bd, std::vector<double> &rsi, std::vector<double> &atr) { double g = 0, q = 0, tr = 0; for (size_t i = 0; i < b.size(); i++) {
      double s = 0, e = 0; if (i >= 19) { for (int k = 0; k < 20; k++) s += b[i - k].close; s /= 20; for (int k = 0; k < 20; k++) e += std::pow(b[i - k].close - s, 2); e = std::sqrt(e / 20); } else s = b[i].close; bd.mil.push_back(s); bd.haut.push_back(s + 2 * e); bd.bas.push_back(s - 2 * e);
      double d = i ? b[i].close - b[i - 1].close : 0; g = (g * 33 + std::max(d, 0.)) / 34; q = (q * 33 + std::max(-d, 0.)) / 34; rsi.push_back(g + q > 0 ? 100 * g / (g + q) : 50); tr = (tr * 13 + (i ? std::max(b[i].high, b[i - 1].close) - std::min(b[i].low, b[i - 1].close) : b[i].high - b[i].low)) / 14; atr.push_back(tr); } };
  x.rates = r; std::vector<MqlRates> f(r.begin(), r.end() - 1), q; for (auto &b : r) { datetime t = b.time - b.time % 14400; if (q.empty() || q.back().time != t) q.push_back({t, b.open, b.high, b.low, b.close, 0, 0, 0}); else { q.back().high = std::max(q.back().high, b.high); q.back().low = std::min(q.back().low, b.low); q.back().close = b.close; } }
  for (auto &b : q) x.t4.push_back(b.time); q.pop_back(); ind(f, x.b30, x.r30, x.atr); ind(q, x.b4, x.r4, x.atr4); for (auto &b : q) x.c4.push_back(b.close); for (auto &b : f) { x.c30.push_back(b.close); x.o30.push_back(b.open); x.h30.push_back(b.high); x.l30.push_back(b.low); }
  x.bid = r.back().close; x.ask = x.bid + .00012; return x;
}
// Le même marché tel que MT5 le voyait à l'ouverture de la bougie k
Symb couper(const Symb &x, int k) {
  Symb y = x; y.rates.resize(k + 1); datetime t = y.rates[k].time; for (auto v : {&y.b30.mil, &y.b30.haut, &y.b30.bas, &y.r30, &y.atr, &y.c30, &y.o30, &y.h30, &y.l30}) v->resize(k);
  int n4 = 0; while (n4 < (int)x.t4.size() && x.t4[n4] <= t) n4++; y.t4.resize(n4); for (auto v : {&y.b4.mil, &y.b4.haut, &y.b4.bas, &y.r4, &y.atr4, &y.c4}) if ((int)v->size() > n4 - 1) v->resize(n4 - 1); return y;
}
// Relit le PNG : la cassure est la dernière bougie, l'échelle des prix suit, et la valeur du RSI n'y est plus
bool coupee(const string &p, const Symb &s, int cassure) {
  auto u = [&](size_t k) { return ((unsigned)(uchar)p[k] << 24) | ((uchar)p[k + 1] << 16) | ((uchar)p[k + 2] << 8) | (uchar)p[k + 3]; }; int l = u(16), h = u(20); size_t k = 8; string z; while (k + 12 <= p.size()) { unsigned n = u(k); string t = p.substr(k + 4, 4); if (crc32(0, (const Bytef *)p.data() + k + 4, n + 4) != u(k + 8 + n)) return false; if (t == "IDAT") z = p.substr(k + 8, n); k += 12 + n; }
  std::vector<uchar> b(h * (l * 3 + 1)); uLongf n = b.size(); if (uncompress(b.data(), &n, (const Bytef *)z.data(), z.size()) != Z_OK || n != b.size()) return false; auto c = [&](int x, int y) { uchar *q = &b[y * (l * 3 + 1) + 1 + x * 3]; return q[0] * 65536 + q[1] * 256 + q[2]; };
  int bord = -1; for (int x = l - 1; x > 0 && bord < 0; x--) if (c(x, 200) == 0xFFFFFF && c(x, 5) == 0xFFFFFF && c(x, 420) == 0xFFFFFF) bord = x; if (bord < 0 || l - bord != M::bordAxe) return false;
  int bougies = (bord + M::pixels - 2) / M::pixels, derniere = M::photoGauche - bougies + 1, x = (bougies - 1) * M::pixels + 1; bool vue = false, rouge = false; for (int y = 1; y < 347; y++) if (c(x, y) != 40) vue = true; for (int y = 352; y < 400; y++) for (int i = 1; i < bord; i++) if (c(i, y) == 0xFF0000) rouge = true;
  return vue && !rouge && derniere == cassure && x + 2 < bord && (int)s.rates.size() > cassure;
}
// Le site répond qu'il n'a encore aucune photo
bool liste(const string &u, const string &d, string &rep) { if (u.find("/rejoue/liste") == string::npos) return false; rep = string(std::count(d.begin(), d.end(), '\n'), '0'); return true; }
string V(bool a) { return Verifier(0, a); }
int main(int argc, char **argv) {
  const string B = "111111111";
  neuf(); VRAI(V(true) == B); VRAI(V(false) != B); neuf(false); VRAI(V(false) == B); VRAI(V(true) != B);
  // Chaque règle, une par une
  neuf(); M::symboles["EURUSD"].c4 = {1.1}; VRAI(V(true) == "011111111"); neuf(); M::symboles["EURUSD"].c4 = {1.1001}; VRAI(V(true) == B); // dans les bandes, du bon côté du milieu
  for (auto [d, ok] : std::vector<std::pair<double, char>>{{.00051, '1'}, {.00049, '0'}, {0, '0'}, {-.001, '0'}}) for (bool a : {true, false}) { neuf(a); M::symboles["EURUSD"].b4.mil[0] = 1.1 - (a ? d : -d); VRAI(V(a)[0] == ok); }
  neuf(); M::symboles["EURUSD"].atr4 = {}; VRAI(V(true)[0] == '0'); neuf(); M::symboles["EURUSD"].b4.mil = {1.1}; VRAI(V(true)[0] == '0'); neuf(); M::symboles["EURUSD"].r4 = {49}; VRAI(V(true) == "011111111");
  neuf(); M::symboles["EURUSD"].c30 = {1.1, 1.1011}; VRAI(V(true) == "101111111"); neuf(); M::symboles["EURUSD"].c30 = {1.1005, 1.1015}; VRAI(V(true) == "101111111");
  neuf(); M::symboles["EURUSD"].b30.haut[115] = 1.106; VRAI(V(true) == "110111111");
  for (double r : {49.9, 70.1}) { neuf(); M::symboles["EURUSD"].r30 = {r}; VRAI(V(true) == "111011111"); } neuf(false); M::symboles["EURUSD"].r30 = {29.9}; VRAI(V(false) == "111011111");
  for (int h : {6, 14, 23}) { neuf(); M::maintenant += (h - 10) * 3600; VRAI(V(true)[4] == '0'); } for (int h : {7, 13}) { neuf(); M::maintenant += (h - 10) * 3600; VRAI(V(true)[4] == '1'); }
  for (auto [mn, imp, dev, ok] : std::vector<std::tuple<int, int, string, char>>{{29, 3, "EUR", '0'}, {29, 3, "USD", '0'}, {32, 3, "USD", '1'}, {10, 1, "USD", '1'}, {10, 3, "JPY", '1'}, {-5, 3, "USD", '0'}, {-29, 3, "EUR", '0'}, {-32, 3, "USD", '1'}}) { neuf(); M::annonces.push_back({dev, {TimeTradeServer() + mn * 60, imp}}); VRAI(V(true)[5] == ok); }
  neuf(); M::calendrier = false; VRAI(V(true)[5] == '0'); neuf(); M::annonces.clear(); VRAI(V(true)[5] == '0');
  neuf(); M::symboles["EURUSD"].atr = {.0018, .001}; VRAI(V(true) == "111111011"); neuf(); M::positions.push_back({99, "EURUSD", 0, .1, 1, 2}); VRAI(V(true) == "111111110");
  for (auto [o, ok] : std::vector<std::pair<double, char>>{{1.10064, '1'}, {1.10066, '0'}, {1.1016, '0'}}) { neuf(); M::symboles["EURUSD"].o30 = {o}; VRAI(V(true)[6] == ok); } neuf(false); M::symboles["EURUSD"].o30 = {1.09}; VRAI(V(false)[6] == '0'); // corps de la cassure
  // Limites : une paire à la fois, deux trades avec l'or
  neuf(); M::positions.push_back({1, "GBPUSD", 0, .1, 1, 2}); VRAI(V(true)[8] == '0' && PlaceLibre("GOLD", 0) && !PlaceLibre("USDCHF", 0) && PlaceLibre("EURUSD", 1)); M::positions.push_back({2, "GOLD", 0, .1, 1, 2}); VRAI(!PlaceLibre("XAUUSD", 0) && !PlaceLibre("GOLD", 0)); neuf(); M::positions.push_back({2, "GOLD#", 0, .1, 1, 2}); VRAI(V(true) == B);
  // Limites de pertes : mercredi 10h GMT
  { auto perte = [](ulong p, double g, datetime ilya, int type = 0) { M::histoire.push_back({p, 0, 0, -.5, .1, TimeTradeServer() - ilya - 60, type}); M::histoire.push_back({p, 1, g, 0, .1, TimeTradeServer() - ilya, type}); pauseVue = 0; };
    neuf(); perte(10, -5, 3600); VRAI(Pause() == ""); perte(11, 9, 1800); VRAI(Pause() == ""); perte(12, -5, 11 * 3600); VRAI(Pause() == ""); perte(13, -5, 6 * 86400); VRAI(Pause() == ""); perte(14, -5, 9 * 3600 + 3000); VRAI(Pause().find("cette semaine") != string::npos && V(true) == "111111110");
    neuf(); perte(10, -5, 3600); perte(11, -5, 60); VRAI(Pause().find("aujourd'hui") != string::npos); M::maintenant += 14 * 3600; VRAI(Pause() == ""); neuf(); perte(10, -5, 3600); perte(11, .3, 60); VRAI(Pause().find("aujourd'hui") != string::npos); // les frais comptent
    neuf(); perte(10, -5, 60); M::histoire.push_back({10, 1, -3, 0, .1, TimeTradeServer()}); pauseVue = 0; VRAI(Pause() == ""); perte(0, -50, 60, 2); perte(0, -50, 60, 2); VRAI(Pause() == ""); M::histoOk = false; pauseVue = 0; VRAI(Pause() != "" && V(true)[8] == '0'); }
  // Stop du plan
  neuf(); VRAI(std::abs(StopPlan(0, true) - 1.09959) < 1e-9); neuf(false); VRAI(std::abs(StopPlan(0, false) - 1.10061) < 1e-9); neuf(); M::symboles["EURUSD"].l30 = {1}; VRAI(StopPlan(0, true) == 0);
  neuf(); M::symboles["EURUSD"].b30.haut.resize(50); VRAI(V(true).substr(1, 2) == "00"); // historique trop court
  // Annonces envoyées à l'application, en heure GMT
  neuf(); annoncesVues = 0; M::annonces = {{"USD", {TimeTradeServer() + 1200, 3}}, {"GBP", {TimeTradeServer() + 60, 1}}, {"JPY", {TimeTradeServer(), 3}}}; VRAI(Annonces() == "[{\"n\":\"Emploi 'US'\",\"m\":\"USD\",\"t\":" + std::to_string(M::maintenant + 1200) + ",\"h\":true}]");
  neuf(); annoncesVues = 0; M::calendrier = false; VRAI(Annonces() == "null"); M::calendrier = true; VRAI(Annonces() != "null"); neuf(); annoncesVues = 0; calendrierOk = false; M::annonces.clear(); VRAI(Annonces() == "null");
  // Exécution : risque et objectif
  neuf(); Executer("a", "EURUSD", true, 1.0952); VRAI(M::positions.size() == 1); { Pos p = M::positions[0]; VRAI(p.type == 0 && std::abs(p.lots - .04) < 1e-9 && std::abs(p.tp - 1.1102) < 1e-9 && std::abs(p.sl - 1.0952) < 1e-9); VRAI((1.1002 - p.sl) * 100000 * p.lots <= 20.000001); VRAI(resultats.find("\"ok\":true") != string::npos); }
  Executer("b", "EURUSD", true, 1.0952); VRAI(M::positions.size() == 1);
  neuf(false); Executer("a", "EURUSD", false, 1.1050); VRAI(M::positions.size() == 1 && M::positions[0].type == 1 && std::abs(M::positions[0].tp - 1.09) < 1e-9 && std::abs(M::positions[0].lots - .04) < 1e-9);
  auto refuse = [&](auto f, bool achat, double stop, const char *s = "EURUSD") { neuf(); f(); Executer("a", s, achat, stop); return M::positions.empty() && resultats.find("\"ok\":false") != string::npos; }; auto rien = [] {};
  VRAI(refuse(rien, false, 1.105)); VRAI(refuse(rien, true, 1.105)); VRAI(refuse(rien, true, 0)); VRAI(refuse(rien, true, 1.1001)); VRAI(refuse(rien, true, .9)); VRAI(refuse(rien, true, 1.09, "GBPUSD"));
  VRAI(refuse([] { M::reel = true; }, true, 1.0952)); VRAI(refuse([] { M::algo = false; }, true, 1.0952)); VRAI(refuse([] { RisquePourcent = 0; }, true, 1.0952)); VRAI(refuse([] { RisquePourcent = 2.1; }, true, 1.0952)); VRAI(refuse([] { GainMinimum = 0.9; }, true, 1.0952)); GainMinimum = 2; VRAI(refuse([] { M::refus = true; }, true, 1.0952)); VRAI(refuse([] { M::minStops = 600; }, true, 1.0952)); VRAI(refuse([] { M::symboles["EURUSD"].r30 = {71}; }, true, 1.0952));
  neuf(); M::reel = AutoriserCompteReel = true; Executer("a", "EURUSD", true, 1.0952); VRAI(M::positions.size() == 1);
  // Clôture : seulement quand toute la position est fermée, frais compris
  neuf(); M::ticket = 77; Executer("a", "EURUSD", true, 1.0952); VRAI(resultats.find("\"ticket\":\"77\"") != string::npos); ArrayResize(suivis, 1); suivis[0] = 77; VRAI(Fermetures() == "");
  M::positions.clear(); VRAI(Fermetures() == ""); M::histoire.push_back({77, 1, 5, 0, .02, TimeTradeServer()}); VRAI(Fermetures() == ""); M::histoire.push_back({77, 1, 15.3, -.3, .02, TimeTradeServer()}); VRAI(Fermetures() == "{\"t\":\"77\",\"g\":19.50,\"f\":" + std::to_string(M::maintenant) + "}"); M::connecte = false; VRAI(Fermetures() == ""); VRAI(Courtier() == Courtier() && Courtier().size() > 3);
  // Test sur le passé : un seul essai par bougie, stop automatique, annonces ignorées
  { auto bas = [] { auto &x = M::symboles["EURUSD"]; x.l30 = {1.0996, 1.0994, 1.0997, 1.0998, 1.0999, 1.0999}; x.h30 = {1.1004, 1.1004, 1.1004, 1.1004, 1.1004, 1.1016}; };
    neuf(); bas(); M::test = true; M::calendrier = false; M::bougie = 2000; OnTick(); VRAI(M::positions.size() == 1 && std::abs(M::positions[0].sl - 1.09929) < 1e-9 && std::abs(M::positions[0].tp - 1.10202) < 1e-9); M::positions.clear(); OnTick(); VRAI(M::positions.empty()); M::bougie = 3800; OnTick(); VRAI(M::positions.size() == 1);
    neuf(); bas(); M::test = true; TestDecalage = 9; M::bougie = 5000; OnTick(); VRAI(M::positions.empty()); TestDecalage = 2; neuf(); bas(); M::test = true; TestStop = 2; M::bougie = 6000; M::symboles["EURUSD"].b30.mil[119] = 1.0999; OnTick(); VRAI(M::positions.size() == 1 && std::abs(M::positions[0].sl - 1.0999) < 1e-9); neuf(); bas(); M::bougie = 7000; OnTick(); VRAI(M::positions.empty()); }
  // Gardien
  auto garde = [&](bool actif, int magie, int entree, int age, double sl, bool bonPlan, int raison = DEAL_REASON_MOBILE, string autre = "GOLD") { neuf(); GardienActif = actif; if (!bonPlan) M::symboles["EURUSD"].r30 = {75}; M::positions.push_back({500, "EURUSD", 0, .1, sl, 0}); M::positions.push_back({501, autre, 0, .1, 0, 0}); M::deals[7] = {{DEAL_ENTRY, entree}, {DEAL_MAGIC, magie}, {DEAL_REASON, raison}, {DEAL_TIME, TimeTradeServer() - age}, {DEAL_POSITION_ID, 500}}; OnTradeTransaction({TRADE_TRANSACTION_DEAL_ADD, 7}, {}, {}); return M::positions.size(); };
  VRAI(garde(true, 0, 0, 1, 1.09, false) == 1); VRAI(M::positions[0].t == 501); VRAI(garde(true, 0, 0, 1, 0, true) == 1); VRAI(garde(true, 0, 0, 1, 1.09, true) == 2); VRAI(garde(true, 0, 0, 1, 1.09, true, DEAL_REASON_MOBILE, "GBPUSD") == 1);
  VRAI(garde(false, 0, 0, 1, 0, false) == 2); VRAI(garde(true, MAGIQUE, 0, 1, 0, false) == 2); VRAI(garde(true, 0, 1, 1, 0, false) == 2); VRAI(garde(true, 0, 0, 600, 0, false) == 2); VRAI(garde(true, 555, 0, 1, 0, false, 3) == 2);
  neuf(); GardienActif = M::reel = true; M::positions.push_back({500, "EURUSD", 0, .1, 0, 0}); Controler(500); VRAI(M::positions.size() == 1);
  // Photo : graphique déjà ouvert, puis graphique ouvert exprès et refermé
  { std::vector<std::array<string, 3>> recu; M::web = [&](const string &u, const string &h, const string &d, string &) { recu.push_back({u, h, d}); return 200; }; M::photo = "\x89PNG" + string(5000, 'x');
    auto quel = [&](const char *t) { return recu.back()[1].find(t) != string::npos; };
    neuf(); M::graphs = {{1, "EURUSD", 240}, {2, "GBPUSD", 30}, {3, "EURUSD", 30}}; PreparerPhoto("p1", "EURUSD", "M30"); VRAI(recu.size() == 1 && quel("image/png") && quel("X-Photo: p1") && recu[0][2] == M::photo && M::photographie == 30 && M::graphs.size() == 3 && photoId == "" && M::fichier == "");
    PreparerPhoto("p2", "EURUSD", "H1"); VRAI(recu.size() == 1 && M::graphs.size() == 4 && M::graphs[3].ind == 2 && photoId == "p2"); M::pret = 0; ContinuerPhoto(); VRAI(recu.size() == 1); M::pret = 1; ContinuerPhoto(); VRAI(recu.size() == 2 && quel("X-Photo: p2") && M::photographie == 60 && M::graphs.size() == 3);
    M::pret = 0; PreparerPhoto("p3", "EURUSD", "D1"); for (int i = 0; i < 5; i++) ContinuerPhoto(); VRAI(recu.size() == 3 && quel("text/plain") && M::graphs.size() == 3); M::pret = 1;
    PreparerPhoto("p4", "GBPUSD", "M30"); VRAI(quel("text/plain")); PreparerPhoto("p5", "EURUSD", "M7"); VRAI(quel("text/plain")); M::photoOk = false; PreparerPhoto("p6", "EURUSD", "M30"); VRAI(quel("text/plain") && quel("p6")); M::photoOk = true;
    PreparerPhoto("p7", "EURUSD", "W1"); OnDeinit(0); VRAI(M::graphs.size() == 3 && recu.size() == 6); M::web = nullptr; M::graphs.clear(); }
  // Rejeu : heure d'été, mêmes signaux qu'en direct, dénouement, photo arrêtée à la cassure
  VRAI(DernierDimanche(2026, 3) == 1774746000 && DernierDimanche(2026, 10) == 1792890000 && Ete(1780000000) && !Ete(1798624800)); neuf(); VRAI(DecalagePasse(1780000000) == 10800 && DecalagePasse(1798624800) == 7200);
  { int total = 0, compares = 0, gagnes = 0; long photos = 0; string dernier; std::vector<std::pair<string, string>> recus;
    M::web = [&](const string &u, const string &h, const string &d, string &rep) { if (liste(u, d, rep)) return 200; photos++; recus.push_back({h, d}); dernier = u; return 200; }; M::photo = "\x89PNG" + string(5000, 'x');
    int tour = 0; for (unsigned graine : {3u, 11u, 29u, 57u, 101u, 211u}) { tour++;
      neuf(); Symb plein = marche(4300, graine, TimeTradeServer()); M::symboles["EURUSD"] = plein; M::annonces.push_back({"USD", {plein.rates[3000].time, 3}}); LancerRejeu("abc", 3); for (int k = 0; k < 5 && rejeuEtape == 1; k++) ContinuerRejeu(); VRAI(rejeuEtape >= 2);
      VRAI(rejeuFiltres[0] > 50 && rejeuFiltres[1] > 0 && rejeuFiltres[8] == ArraySize(rejoues)); for (int k = 1; k < 9; k++) VRAI(rejeuFiltres[k] <= rejeuFiltres[k - 1]); for (int k = 1; k < ArraySize(rejoues); k++) VRAI(rejoues[k].entree < rejoues[k - 1].entree);
      auto liste = rejoues.v; int libres = rejeuFiltres[6], avant = ArraySize(rejoues); datetime garde = M::maintenant; int trouves = 0;
      for (int k = 4300 - (3 * 22 * 48 + 120) + 103; k < 4300; k++) for (bool a : {true, false}) {
        M::symboles["EURUSD"] = couper(plein, k); datetime t = plein.rates[k].time; M::maintenant = t - DecalagePasse(t); calendrierOk = true; calendrierVu = M::maintenant; string v = Verifier(0, a); compares++;
        bool direct = v.substr(0, 7) == "1111111"; if (direct) trouves++; for (auto &y : liste) if (y.entree == t && y.achat == a) VRAI(direct); M::maintenant = garde; }
      VRAI(trouves == libres); { double s = 0; int g = 0; for (auto &y : liste) s += y.gain, g += y.gain > 0; VRAI(std::abs(rejeuObjR[2] - s) < 1e-6 && rejeuObjG[2] == g && rejeuObjN[2] == avant && rejeuObjN[0] == avant && rejeuObjG[0] >= rejeuObjG[1] && rejeuObjG[1] >= g); } M::symboles["EURUSD"] = plein;
      for (auto &y : liste) { total++; gagnes += y.gain > 0; auto &R = plein.rates; int i = 0; while (R[i].time != y.entree) i++; double s = y.achat ? 1 : -1, sp = .00012, risque = (y.prix - y.stop) * s; VRAI(R[i - 1].time == y.bougie && risque > 0 && std::abs((y.objectif - y.prix) * s - 2 * risque) < 1e-9 && std::abs(y.prix - (R[i].open + (y.achat ? sp : 0))) < 1e-9);
        for (; R[i].time < y.sortie; i++) VRAI(y.achat ? R[i].low > y.stop && R[i].high < y.objectif : R[i].high + sp < y.stop && R[i].low + sp > y.objectif); VRAI(std::abs((y.fin - y.prix) * s / risque - y.gain) < 1e-9 && y.gain <= 2.5); }
      recus.clear(); photos = 0; std::set<string> images; M::sansEntete = tour % 2; { int t[6][5] = {{100, 8, 3, 0, 98}, {60, 8, 4, 0, 98}, {190, 8, 3, 1, 75}, {100, 16, 4, 1, 98}, {240, 8, 3, 0, 60}, {112, 8, 3, 0, 110}}; auto c = t[tour - 1]; M::largeurFenetre = c[0]; M::pixels = c[1]; M::octetsBmp = c[2]; M::bmpEnvers = c[3]; M::bordAxe = c[4]; } for (int f = 0; f < avant; f++) { Rejoue y = rejoues[f]; for (int k = 0; k < 10 && rejeuFait == f; k++) EnvoyerRejoue(); VRAI(rejeuFait == f + 1 && coupee(recus.back().second, plein, iBarShift("EURUSD", PERIOD_M30, y.bougie, false)) && recus.back().first.find("X-Trade: EURUSD|" + string(y.achat ? "achat" : "vente") + "|") != string::npos); images.insert(recus.back().second);
        if (getenv("DESSINS") && f < 3) { std::ofstream(string(getenv("DESSINS")) + "/" + std::to_string(graine) + "-" + std::to_string(f) + (y.achat ? "-achat" : "-vente") + ".png", std::ios::binary) << recus.back().second; std::cout << graine << "-" << f << " " << TimeToString(y.bougie - 7200, 3) << " GMT\n"; } } M::sansEntete = false; M::largeurFenetre = 100; M::pixels = 8; M::octetsBmp = 3; M::bmpEnvers = false; M::bordAxe = 98; ContinuerRejeu();
      VRAI((int)images.size() == avant && rejeuRates == 0 && photos == avant && rejeuEtape == 3 && M::graphs.size() == (avant ? 1u : 0u) && EtatRejeu().find("\"e\":3") != string::npos); FinirRejeu(); VRAI(M::graphs.empty() && EtatRejeu() == ""); }
    VRAI(total > 5); std::cout << "Rejeu : " << compares << " instants comparés au direct, " << total << " trades, " << gagnes << " gagnés\n";
    // Graphique qui ne bouge pas : aucune photo fausse ; site en panne ; arrêt demandé ; historique absent
    neuf(); Symb plein = marche(4300, 3, TimeTradeServer()); for (unsigned g = 3; ; g++) { M::symboles["EURUSD"] = plein = marche(4300, g, TimeTradeServer()); LancerRejeu("abc", 3); for (int k = 0; k < 5 && rejeuEtape == 1; k++) ContinuerRejeu(); if (rejeuEtape == 2 && ArraySize(rejoues) > 3) break; FinirRejeu(); }
    photos = 0; int n = ArraySize(rejoues); for (auto &y : rejoues.v) y.bougie -= 1800; for (int i = 0; i < n * 9 + 3; i++) ContinuerRejeu(); VRAI(photos == 0 && rejeuRates == n && rejeuEtape == 3); FinirRejeu(); // jamais une photo dont la dernière bougie n'est pas la cassure
    datetime garde = M::maintenant; M::web = [&](const string &, const string &, const string &, string &) { return 500; }; LancerRejeu("abc", 3); for (int i = 0; i < 10; i++) ContinuerRejeu(); VRAI(rejeuEtape == 2); for (int i = 0; i < 40; i++) M::maintenant += 121, ContinuerRejeu(); VRAI(rejeuEtape == 3 && rejeuMessage != "" && rejeuFait == 0); FinirRejeu(); M::maintenant = garde;
    // Limite du jour : deux photos, puis plus aucun envoi avant la demi-heure suivante ; reprise sans renvoyer les photos déjà reçues
    { int recues = 0, essais = 0, jour = 2; string liste2; std::vector<string> noms2; M::web = [&](const string &u, const string &h, const string &d, string &rep) { if (liste(u, d, rep)) { for (size_t k = 0; k < rep.size() && k < liste2.size(); k++) rep[k] = liste2[k]; return 200; } essais++; if (recues >= jour) return 429; recues++; noms2.push_back(h.substr(h.find("X-Trade"))); return 200; };
      LancerRejeu("abc", 3); for (int i = 0; i < 60; i++) ContinuerRejeu(); int t = ArraySize(rejoues); VRAI(t > 3 && recues == 2 && essais == 3 && rejeuDemain && rejeuFait == 2 && rejeuEtape == 2 && M::graphs.empty() && EtatRejeu().find("\"j\":true") != string::npos);
      M::maintenant += 1801; jour = 3; for (int i = 0; i < 60; i++) ContinuerRejeu(); VRAI(recues == 3 && rejeuDemain); FinirRejeu(); M::maintenant = garde; VRAI(!rejeuDemain);
      jour = 999; liste2 = "111"; LancerRejeu("abc", 3); for (int i = 0; i < t * 9 + 20; i++) ContinuerRejeu(); VRAI(rejeuEtape == 3 && rejeuFait == t && recues == t && (int)std::set<string>(noms2.begin(), noms2.end()).size() == t && std::count(noms2[0].begin(), noms2[0].end(), '|') == 17); FinirRejeu(); }
    M::web = [&](const string &, const string &, const string &, string &) { return 410; }; LancerRejeu("abc", 3); for (int i = 0; i < 6; i++) ContinuerRejeu(); VRAI(rejeuId == "" && M::graphs.empty());
    neuf(); M::symboles["EURUSD"].rates.clear(); LancerRejeu("abc", 3); for (int i = 0; i < 70; i++) ContinuerRejeu(); VRAI(rejeuEtape == 3 && rejeuMessage.find("Historique") == 0); FinirRejeu(); LancerRejeu("x", 121); VRAI(rejeuId == ""); M::web = nullptr;
    // Dix ans : résultats complets, photos par paquets de 900, prix reçus par morceaux, réglage de MT5, vieilles bougies sans spread
    { neuf(); Symb dix = marche(126840, 5, TimeTradeServer()); for (int k = 0; k < 60000; k++) dix.rates[k].spread = 0; M::symboles["EURUSD"] = dix;
      M::maxBarres = 100000; LancerRejeu("abc", 120); ContinuerRejeu(); VRAI(rejeuEtape == 3 && rejeuMessage.find("Max. barres") != string::npos); FinirRejeu(); M::maxBarres = 500000;
      M::symboles["EURUSD"].rates = std::vector<MqlRates>(dix.rates.end() - 50000, dix.rates.end()); LancerRejeu("abc", 120); for (int k = 0; k < 8; k++) ContinuerRejeu(); VRAI(rejeuEtape == 1); M::symboles["EURUSD"] = dix; for (int k = 0; k < 14 && rejeuEtape == 1; k++) ContinuerRejeu(); VRAI(rejeuEtape == 2);
      int n = 0, g = 0, a = 0, ans = 0; double r = 0; for (int k = 0; k < ANNEES; k++) n += rejeuAnN[k], g += rejeuAnG[k], r += rejeuAnR[k], ans += rejeuAnN[k] > 0; VRAI(n == rejeuFiltres[8] && n == rejeuDevN[0] && g == rejeuDevG[0] && std::abs(r - rejeuDevR[0]) < 1e-6 && ans >= 10 && ArraySize(rejoues) == std::min(n, 3000) && rejeuPire > 0 && rejeuCreux > 0 && rejeuDevD[0] == dix.rates[103].time);
      for (auto &y : rejoues.v) if (y.achat) { int i = iBarShift("EURUSD", PERIOD_M30, y.entree, false); VRAI(std::abs(y.prix - dix.rates[126840 - i].open - .00012) < 1e-9); }
      string e = EtatRejeu(); VRAI(e.find("\"d\":[[\"EURUSD\"," + std::to_string(n)) != string::npos && e.size() < 3000); std::cout << "Dix ans : " << n << " trades sur " << ans << " années, " << ArraySize(rejoues) << " photos\n"; { auto l = rejoues.v; while (rejoues.v.size() < 1300) for (auto y : l) { y.entree += 60 * (int)rejoues.v.size(); rejoues.v.push_back(y); } int t = ArraySize(rejoues), deja = rejeuDevN[0]; datetime limite; { auto v = rejoues.v; std::sort(v.begin(), v.end(), [](auto &x, auto &y) { return x.entree > y.entree; }); limite = v[899].entree; } Classer(); VRAI(ArraySize(rejoues) == t && rejeuDevN[0] == deja + t); for (int k = 0; k < t; k++) VRAI(k < 900 ? rejoues[k].entree >= limite : rejoues[k].entree <= limite); } FinirRejeu(); } }
  std::cout << "Programme MT5 (simulation) : " << faits << " vérifications réussies\n";
  // Bout en bout avec le vrai serveur : essais <adresse> <code> <secondes>
  if (argc > 3) {
    neuf(); M::maintenant = time(nullptr) / 60 * 60; M::annonces = {{"USD", {TimeTradeServer() + 1200, 3}}}; annoncesVues = 0; HeureDebut = 0; HeureFin = 24; MinutesAnnonce = 5; GardienActif = false; AdresseSite = argv[1]; CodeLiaison = argv[2];
    M::web = [](const string &u, const string &h, const string &d, string &r) { FILE *f = fopen("/tmp/mt5-envoi", "w"); fwrite(d.data(), 1, d.size(), f); fclose(f); string c = "curl -s --noproxy localhost -w '%{http_code}'"; for (size_t i = 0, j; (j = h.find("\r\n", i)) != string::npos; i = j + 2) c += " -H '" + h.substr(i, j - i) + "'"; c += " --data-binary @/tmp/mt5-envoi " + u; FILE *p = popen(c.c_str(), "r"); char b[999]; size_t n; while ((n = fread(b, 1, 999, p))) r.append(b, n); pclose(p); int code = r.size() >= 3 ? atoi(r.substr(r.size() - 3).c_str()) : 0; r.resize(r.size() >= 3 ? r.size() - 3 : 0); return code ? code : -1; };
    if (argc > 4) for (unsigned g = atoi(argv[4]); ; g++) { M::symboles["EURUSD"] = marche(4300, g, TimeTradeServer()); FinirRejeu(); LancerRejeu("abc", 3); for (int k = 0; k < 5 && rejeuEtape == 1; k++) ContinuerRejeu(); int n = ArraySize(rejoues); FinirRejeu(); if (n >= 5) { std::cout << "trades " << n << std::endl; break; } }
    if (FILE *f = fopen("/tmp/mt5-photo.png", "rb")) { char b[4096]; size_t n; M::photo = ""; while ((n = fread(b, 1, 4096, f))) M::photo.append(b, n); fclose(f); }
    for (int i = 0; i < atoi(argv[3]) * 2; i++) { OnTimer(); if (i == 0) std::cout << message << std::endl; M::maintenant = time(nullptr); if (M::positions.size() && FILE_EXISTE("/tmp/mt5-fermer")) { M::histoire.push_back({M::positions[0].t, 1, 31.2, -.7, M::positions[0].lots, TimeTradeServer()}); M::positions.clear(); M::symboles["EURUSD"].r30 = {75}; std::remove("/tmp/mt5-fermer"); } std::system("sleep 0.5"); }
  }
}
