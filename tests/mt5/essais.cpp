#include "simulateur.h"
#include <array>
void Afficher(); void Garder(); bool DansHoraires(); void Echanger(); void Controler(ulong); void Executer(string, string, bool, double); bool EnTest(); void Tester(); datetime HeureGmt(); bool MarcheOuvert(string); string Verifier(int, bool); string ToutBon(); double StopTest(int, bool); bool Lire(int, int, int, Tab<double> &);
void PreparerPhoto(string, string, string); void ContinuerPhoto(); void FinirPhoto(); void Photographier(long); void EnvoyerErreur(string); void Transmettre(string, Tab<char> &); bool LirePeriode(string, ENUM_TIMEFRAMES &);
double StopPlan(int, bool); bool PlaceLibre(string, ulong); string Pause(); bool EstOr(string); long Decalage();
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
  M::symboles["EURUSD"] = signal(achat); calendrierVu = 0; resultats = ""; ArrayResize(aControler, 0); ArrayResize(suivis, 0); M::histoire.clear(); M::histoOk = true; pauseVue = 0; M::test = false; M::connecte = true; TestStop = 1; RisquePourcent = 2; AutoriserCompteReel = GardienActif = false; Symboles = "EURUSD"; VRAI(OnInit() == INIT_SUCCEEDED); }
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
  VRAI(refuse([] { M::reel = true; }, true, 1.0952)); VRAI(refuse([] { M::algo = false; }, true, 1.0952)); VRAI(refuse([] { RisquePourcent = 0; }, true, 1.0952)); VRAI(refuse([] { RisquePourcent = 2.1; }, true, 1.0952)); VRAI(refuse([] { GainMinimum = 1.9; }, true, 1.0952)); GainMinimum = 2; VRAI(refuse([] { M::refus = true; }, true, 1.0952)); VRAI(refuse([] { M::minStops = 600; }, true, 1.0952)); VRAI(refuse([] { M::symboles["EURUSD"].r30 = {71}; }, true, 1.0952));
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
  std::cout << "Programme MT5 (simulation) : " << faits << " vérifications réussies\n";
  // Bout en bout avec le vrai serveur : essais <adresse> <code> <secondes>
  if (argc > 3) {
    neuf(); M::maintenant = time(nullptr) / 60 * 60; M::annonces = {{"USD", {TimeTradeServer() + 1200, 3}}}; annoncesVues = 0; HeureDebut = 0; HeureFin = 24; MinutesAnnonce = 5; GardienActif = false; AdresseSite = argv[1]; CodeLiaison = argv[2];
    M::web = [](const string &u, const string &h, const string &d, string &r) { FILE *f = fopen("/tmp/mt5-envoi", "w"); fwrite(d.data(), 1, d.size(), f); fclose(f); string c = "curl -s --noproxy localhost -w '%{http_code}'"; for (size_t i = 0, j; (j = h.find("\r\n", i)) != string::npos; i = j + 2) c += " -H '" + h.substr(i, j - i) + "'"; c += " --data-binary @/tmp/mt5-envoi " + u; FILE *p = popen(c.c_str(), "r"); char b[999]; size_t n; while ((n = fread(b, 1, 999, p))) r.append(b, n); pclose(p); int code = r.size() >= 3 ? atoi(r.substr(r.size() - 3).c_str()) : 0; r.resize(r.size() >= 3 ? r.size() - 3 : 0); return code ? code : -1; };
    if (FILE *f = fopen("/tmp/mt5-photo.png", "rb")) { char b[4096]; size_t n; M::photo = ""; while ((n = fread(b, 1, 4096, f))) M::photo.append(b, n); fclose(f); }
    for (int i = 0; i < atoi(argv[3]) * 2; i++) { OnTimer(); if (i == 0) std::cout << message << std::endl; M::maintenant = time(nullptr); if (M::positions.size() && FILE_EXISTE("/tmp/mt5-fermer")) { M::histoire.push_back({M::positions[0].t, 1, 31.2, -.7, M::positions[0].lots, TimeTradeServer()}); M::positions.clear(); M::symboles["EURUSD"].r30 = {75}; std::remove("/tmp/mt5-fermer"); } std::system("sleep 0.5"); }
  }
}
