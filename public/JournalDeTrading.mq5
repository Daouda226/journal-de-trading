//+------------------------------------------------------------------+
//| Journal de trading : passe les ordres demandes dans              |
//| l'application, seulement si le plan de trading est respecte.     |
//| Il ne choisit jamais un trade tout seul.                         |
//+------------------------------------------------------------------+
#property copyright "Journal de trading"
#property version   "2.51"
#include <Trade\Trade.mqh>

input string AdresseSite="https://journal-de-trading.bilyboyouedraogo1.workers.dev"; // Adresse du site
input string CodeLiaison="";              // Code de liaison (application, Reglages)
input string Symboles="EURUSD,GBPUSD,USDCHF,GOLD"; // Symboles, comme dans MT5
input double RisquePourcent=0;            // Risque par trade en % (obligatoire, 2 au plus)
input double GainMinimum=1.0;             // Objectif : nombre de fois le risque (1 au moins)
input bool   AutoriserCompteReel=false;   // Autoriser le compte reel
input bool   GardienActif=false;          // Gardien : fermer les trades manuels hors plan
input bool   EnregistrerManuels=true;     // Inscrire dans le journal les trades ouverts a la main dans MT5
input int    HeureDebut=7;                // Debut (heure GMT)
input int    HeureFin=14;                 // Fin (heure GMT)
input int    MinutesAnnonce=30;           // Minutes sans trade avant une annonce importante
input int    MinutesApres=30;             // Minutes sans trade apres une annonce importante
input int    PertesParJour=2;             // Arret apres ce nombre de pertes dans la journee
input int    PertesParSemaine=3;          // Arret apres ce nombre de pertes dans la semaine
input int    PeriodeRSI=34;               // RSI : periode
input int    PeriodeBandes=20;            // Bollinger : periode
input double EcartBandes=2.0;             // Bollinger : ecart
input int    BougiesResserrees=5;         // Bougies resserrees avant la cassure
input double SeuilResserrement=25;        // Resserre : parmi les x % les plus faibles
input int    BougiesComparees=100;        // ... des y dernieres bougies
input int    PeriodeATR=14;               // Volatilite : periode ATR
input int    BougiesPente=5;              // H4 : pente de la bande du milieu, sur x bougies
input double PenteMinimum=0.25;           // H4 : pente minimum, en part de l'ATR H4
input double CorpsMinimum=0.5;            // Cassure : corps minimum, en part de la bougie
input double MargeStop=0.1;               // Stop : marge, en part de l'ATR M30
input int    TestDecalage=2;              // Test sur le passe : avance du serveur sur GMT (heures)
input int    TestStop=1;                  // Test : stop 1 = celui du plan, 2 = bande du milieu

#define MAGIQUE 34300714
// Ordre des verifications : tendance, cassure, resserrement, RSI, horaires, annonces, volatilite et corps, marche ouvert, limites
#define REGLES 9

string noms[];
int hBandesH4[];
int hRsiH4[];
int hBandesM30[];
int hRsiM30[];
int hAtr[];
int hAtrH4[];
CTrade trade;
string resultats="";       // comptes rendus pas encore recus par le site
string message="Demarrage";
datetime dernierEchange=0;
datetime pauseVue=0;
string pause="";           // limite de pertes atteinte
datetime calendrierVu=0;
bool calendrierOk=false;
datetime annoncesVues=0;
string annonces="null";    // annonces importantes envoyees a l'application
ulong aControler[];         // positions manuelles a controler par le gardien

datetime derniere[];        // test : derniere bougie M30 traitee
ulong suivis[];             // positions que le journal veut voir cloturees

#define FICHIER_PHOTO "journal-photo.png"
#define FICHIER_BMP "journal-rejeu.bmp"
string photoId="";          // photo du graphique demandee par l'application
string photoSymbole="";
ENUM_TIMEFRAMES photoPeriode=PERIOD_M30;
long photoGraphique=0;      // graphique ouvert expres, a refermer
int photoBandes=INVALID_HANDLE;
int photoRsi=INVALID_HANDLE;
int photoAttente=0;

// Laboratoire : d'autres signaux d'entree, testes sur dix ans, sans photo
#define LABO_IDEES 11       // la derniere : suivi de tendance en journalier
#define TEND_VARIANTES 12   // 3 durees x 2 stops x 2 filtres
#define TEND_JOURS 6500     // environ 25 ans
#define TEND_CONTROLE 2016
#define LABO_CASES 60       // idees x 3 objectifs x 2 periodes
#define LABO_CONTROLE 2023  // annees de controle : a partir de celle-ci
struct Serie
  {
   MqlRates          r[];
   double            mil[];
   double            haut[];
   double            bas[];
   double            rsi[];
   double            atr[];
   int               n;
   int               duree;    // secondes par bougie
  };
Serie lab15;
Serie lab30;
Serie lab60;
Serie lab240;
Serie labJour;
string laboId="";
int laboEtape=0;            // 1 calcul, 3 fini
int laboK=0;                // symbole en cours
int laboI=0;                // idee en cours
int laboVu=0;
int laboStable=0;
datetime laboDepart=0;
string laboIgnores="";
int laboPlan[];             // cassures du plan en M30, puis en M15 : 1 achat, -1 vente
int laboN[LABO_CASES];
int laboG[LABO_CASES];
double laboS[LABO_CASES];
double laboC[LABO_CASES];   // somme des carres
// Suivi de tendance : symbole x variante x periode
int tendN[];
int tendG[];
double tendS[];
double tendC[];
double tendW[];              // part du swap dans la somme

// Trades ouverts a la main dans MT5, a inscrire dans le journal
ulong vus[];                // positions que le site connait deja
string recentes="";         // positions deja fermees, pas encore inscrites
datetime recentesVues=0;
string posTicket="";        // photo d'entree en cours
int posI=0;
datetime posHeure=0;

// Rejeu du passe : les signaux du plan retrouves dans l'historique des prix
#define REJEU_MAX 3000   // photos ; les resultats comptent tous les trades
#define REJEU_JOUR 900   // photos que le site accepte par jour
#define ANNEES 60     // a partir de 2000
struct Rejoue
  {
   int               i;
   bool              achat;
   datetime          bougie;   // ouverture de la bougie de cassure
   datetime          entree;
   datetime          sortie;
   double            prix;
   double            stop;
   double            objectif;
   double            fin;
   double            gain;     // en nombre de fois le risque
   string            mesures;
   string            criteres; // pente H4, taille, espace libre, stop
   bool              deja;     // photo deja dans le journal
  };
Rejoue rejoues[];
string rejeuId="";
int rejeuMois=0;
int rejeuEtape=0;           // 1 lecture des prix, 2 photos, 3 fini
int rejeuK=0;               // symbole en cours
int rejeuVu=0;              // bougies recues au dernier passage
int rejeuAttente=0;
int rejeuFait=0;
int rejeuRates=0;           // photos impossibles
long rejeuGraphique=0;
int rejeuGraphiqueI=-1;
string rejeuMessage="";
int rejeuFiltres[9];
// Les memes signaux avec un objectif de 1, 1.5 et 2 fois le risque
int rejeuObjN[3];
int rejeuObjG[3];
double rejeuObjR[3];
// Resultats de tous les trades, avec ou sans photo : par symbole, puis par annee
int rejeuStable=0;
int rejeuBloque=0;          // passages avec les prix complets mais des indicateurs en retard
int rejeuEchecs=0;
int rejeuUtile=0;           // bougies utilisables pour le symbole en cours
int rejeuCalcul=0;          // bougies calculees par les indicateurs
int rejeuLues=0;
datetime rejeuDepart=0;
bool rejeuPasser=false;     // symbole illisible : on continue avec les autres
string rejeuIgnores="";
int rejeuListe=0;           // trades dont le site a dit s'il a deja la photo
int rejeuPannes=0;
datetime rejeuReprise=0;    // rien a envoyer avant cette heure
bool rejeuDemain=false;     // limite du jour atteinte
int rejeuDevN[];
int rejeuDevG[];
double rejeuDevR[];
long rejeuDevD[];           // premiere bougie lue
int rejeuAnN[ANNEES];
int rejeuAnG[ANNEES];
double rejeuAnR[ANNEES];
int rejeuPire=0;            // plus longue suite de pertes
double rejeuCreux=0;        // plus forte baisse, en fois le risque

//+------------------------------------------------------------------+
void CreerIndicateurs(int i)
  {
   hBandesH4[i]=iBands(noms[i],PERIOD_H4,PeriodeBandes,0,EcartBandes,PRICE_CLOSE);
   hRsiH4[i]=iRSI(noms[i],PERIOD_H4,PeriodeRSI,PRICE_CLOSE);
   hBandesM30[i]=iBands(noms[i],PERIOD_M30,PeriodeBandes,0,EcartBandes,PRICE_CLOSE);
   hRsiM30[i]=iRSI(noms[i],PERIOD_M30,PeriodeRSI,PRICE_CLOSE);
   hAtr[i]=iATR(noms[i],PERIOD_M30,PeriodeATR);
   hAtrH4[i]=iATR(noms[i],PERIOD_H4,PeriodeATR);
  }

// MT5 ne recalcule pas toujours un indicateur quand d'anciens prix arrivent, surtout marche ferme : on en cree de neufs
void RefaireIndicateurs(int i)
  {
   IndicatorRelease(hBandesH4[i]);
   IndicatorRelease(hRsiH4[i]);
   IndicatorRelease(hBandesM30[i]);
   IndicatorRelease(hRsiM30[i]);
   IndicatorRelease(hAtr[i]);
   IndicatorRelease(hAtrH4[i]);
   CreerIndicateurs(i);
   Print("Journal, rejeu : indicateurs recrees pour ",noms[i]);
  }

int OnInit()
  {
   int n=StringSplit(Symboles,',',noms);
   ArrayResize(hBandesH4,n);
   ArrayResize(hRsiH4,n);
   ArrayResize(hBandesM30,n);
   ArrayResize(hRsiM30,n);
   ArrayResize(hAtr,n);
   ArrayResize(hAtrH4,n);
   ArrayResize(derniere,n);
   for(int i=0; i<n; i++)
     {
      derniere[i]=0;
      StringTrimLeft(noms[i]);
      StringTrimRight(noms[i]);
      if(!SymbolSelect(noms[i],true))
        {
         Alert("Journal : symbole introuvable : "+noms[i]+". Corrigez le parametre Symboles.");
         return(INIT_PARAMETERS_INCORRECT);
        }
      CreerIndicateurs(i);
     }
   trade.SetExpertMagicNumber(MAGIQUE);
   trade.SetDeviationInPoints(20);
   EventSetTimer(3);
   Afficher();
   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   FinirPhoto();
   FinirRejeu();
   Comment("");
  }

void OnTick()
  {
   if(EnTest())
      Tester();
  }

void OnTimer()
  {
   if(EnTest())
      return;
   Garder();
   if(photoId!="")
      ContinuerPhoto();
   if(posTicket!="")
      ContinuerPosition();
   else
      if(rejeuId!="")
         ContinuerRejeu();
      else
         if(laboId!="")
            ContinuerLabo();
   // Hors des horaires du plan, un echange toutes les 6 secondes suffit
   if(!DansHoraires() && (rejeuId=="" || rejeuDemain) && resultats=="" && TimeLocal()-dernierEchange<6)
      return;
   Echanger();
   Afficher();
  }

//+------------------------------------------------------------------+
//| Test du plan sur le passe (testeur de strategie de MT5)          |
//+------------------------------------------------------------------+
bool EnTest()
  {
   return(MQLInfoInteger(MQL_TESTER)!=0);
  }

// Le testeur ne connait pas l'heure GMT : on la deduit de l'heure du serveur
datetime HeureGmt()
  {
   return(EnTest() ? TimeCurrent()-TestDecalage*3600 : TimeGMT());
  }

// A chaque nouvelle bougie M30, prend le trade si le plan est respecte.
// Les annonces economiques ne sont pas disponibles dans le testeur : cette regle est ignoree.
void Tester()
  {
   for(int i=0; i<ArraySize(noms); i++)
     {
      datetime t=iTime(noms[i],PERIOD_M30,0);
      if(t==0 || t==derniere[i] || !MarcheOuvert(noms[i]))
         continue;
      derniere[i]=t;
      for(int k=0; k<2; k++)
        {
         bool achat=(k==0);
         if(Verifier(i,achat)!=ToutBon())
            continue;
         double stop=StopTest(i,achat);
         if(stop>0)
            Executer("test",noms[i],achat,stop);
         resultats="";
        }
     }
  }

double StopTest(int i,bool achat)
  {
   double r[];
   if(TestStop==2)
      return(Lire(hBandesM30[i],0,1,r) ? r[0] : 0);
   return(StopPlan(i,achat));
  }

double StopPlan(int i,bool achat)
  {
   MqlTick k;
   return(SymbolInfoTick(noms[i],k) ? StopA(i,achat,1,k.ask-k.bid) : 0);
  }

// Stop du plan : au-dela des bougies resserrees et de la cassure, avec une marge. 0 si inconnu.
// d : decalage de la bougie de cassure, 1 pour la derniere cloturee
double StopA(int i,bool achat,int d,double spread)
  {
   double r[],atr[];
   int n=BougiesResserrees+1;
   int lus=achat ? CopyLow(noms[i],PERIOD_M30,d,n,r) : CopyHigh(noms[i],PERIOD_M30,d,n,r);
   if(lus!=n || !LireA(hAtr[i],0,d,1,atr))
      return(0);
   double x=r[0];
   for(int j=1; j<n; j++)
      x=achat ? MathMin(x,r[j]) : MathMax(x,r[j]);
   // Une vente se ferme au prix Ask : on ajoute le spread
   x=achat ? x-MargeStop*atr[0] : x+MargeStop*atr[0]+spread;
   return(NormalizeDouble(x,(int)SymbolInfoInteger(noms[i],SYMBOL_DIGITS)));
  }

//+------------------------------------------------------------------+
//| Etat du compte                                                   |
//+------------------------------------------------------------------+
bool CompteReel()
  {
   return(AccountInfoInteger(ACCOUNT_TRADE_MODE)!=ACCOUNT_TRADE_MODE_DEMO);
  }

// Vide si les ordres sont permis, sinon la raison
string Blocage()
  {
   if(RisquePourcent<=0 || RisquePourcent>2)
      return("Votre plan : mettez RisquePourcent a 2 au plus dans MT5");
   if(GainMinimum<1)
      return("Votre plan : mettez GainMinimum a 1 au moins dans MT5");
   if(EnTest())
      return("");
   if(CompteReel() && !AutoriserCompteReel)
      return("Compte reel non autorise dans MT5");
   if(!TerminalInfoInteger(TERMINAL_CONNECTED))
      return("MT5 n'est pas connecte au courtier");
   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) || !MQLInfoInteger(MQL_TRADE_ALLOWED))
      return("Activez Algo Trading dans MT5");
   if(!AccountInfoInteger(ACCOUNT_TRADE_ALLOWED) || !AccountInfoInteger(ACCOUNT_TRADE_EXPERT))
      return("Le courtier refuse les ordres automatiques sur ce compte");
   return("");
  }

bool DansHoraires()
  {
   return(HeureDuPlan(HeureGmt()));
  }

bool HeureDuPlan(datetime gmt)
  {
   MqlDateTime t;
   TimeToStruct(gmt,t);
   return(t.hour>=HeureDebut && t.hour<HeureFin);
  }

//+------------------------------------------------------------------+
//| Regles du plan                                                   |
//+------------------------------------------------------------------+
// Les n dernieres valeurs de bougies cloturees. r[n-1] est la plus recente.
bool Lire(int handle,int tampon,int n,double &r[])
  {
   return(LireA(handle,tampon,1,n,r));
  }

bool LireA(int handle,int tampon,int d,int n,double &r[])
  {
   return(handle!=INVALID_HANDLE && CopyBuffer(handle,tampon,d,n,r)==n);
  }

// Vrai seulement si le calendrier repond et ne contient aucune annonce importante proche, avant ou apres
bool SansAnnonce(string symbole)
  {
   if(EnTest())
      return(true);
   return(SansAnnonceA(symbole,TimeTradeServer()));
  }

// t : heure du serveur
bool SansAnnonceA(string symbole,datetime t)
  {
   MqlCalendarValue v[];
   datetime ici=TimeTradeServer();
   // Un calendrier vide sur deux semaines est un calendrier en panne
   if(TimeLocal()-calendrierVu>600)
     {
      calendrierVu=TimeLocal();
      calendrierOk=(CalendarValueHistory(v,ici-7*86400,ici+7*86400,NULL,"USD")>0);
     }
   if(!calendrierOk)
      return(false);
   string monnaies[2];
   monnaies[0]=SymbolInfoString(symbole,SYMBOL_CURRENCY_BASE);
   monnaies[1]=SymbolInfoString(symbole,SYMBOL_CURRENCY_PROFIT);
   for(int k=0; k<2; k++)
     {
      if(StringLen(monnaies[k])!=3 || StringSubstr(monnaies[k],0,1)=="X")
         continue;
      ResetLastError();
      int n=CalendarValueHistory(v,t-MinutesApres*60-60,t+MinutesAnnonce*60+60,NULL,monnaies[k]);
      if(n<0)
         return(false);
      for(int j=0; j<n; j++)
        {
         MqlCalendarEvent e;
         if(!CalendarEventById(v[j].event_id,e))
            return(false);
         if(e.importance==CALENDAR_IMPORTANCE_HIGH && e.time_mode==CALENDAR_TIMEMODE_DATETIME)
            return(false);
        }
     }
   return(true);
  }

bool MarcheOuvert(string symbole)
  {
   MqlTick k;
   if(!SymbolInfoTick(symbole,k) || k.bid<=0 || k.ask<=0)
      return(false);
   return(TimeTradeServer()-k.time<120 && SymbolInfoInteger(symbole,SYMBOL_TRADE_MODE)==SYMBOL_TRADE_MODE_FULL);
  }

bool EstOr(string symbole)
  {
   return(StringFind(symbole,"GOLD")>=0 || StringFind(symbole,"XAU")>=0);
  }

// Au plus une paire de devises a la fois, et deux trades en tout avec l'or. sauf : position a ne pas compter.
bool PlaceLibre(string symbole,ulong sauf)
  {
   int total=0;
   for(int i=PositionsTotal()-1; i>=0; i--)
     {
      string s=PositionGetSymbol(i);
      if(s=="")
         return(false);
      if(sauf>0 && (ulong)PositionGetInteger(POSITION_TICKET)==sauf)
         continue;
      if(s==symbole || (!EstOr(s) && !EstOr(symbole)))
         return(false);
      total++;
     }
   return(total<2);
  }

// Vide si les limites de pertes ne sont pas atteintes, sinon la raison. Jours et semaines en heure GMT.
string Pause()
  {
   datetime t=HeureGmt();
   if(pauseVue==t && t>0)
      return(pause);
   pauseVue=t;
   pause="Historique des trades illisible";
   MqlDateTime m;
   TimeToStruct(t,m);
   long decalage=EnTest() ? TestDecalage*3600 : Decalage();
   long jour=(long)t-(long)t%86400;
   long semaine=jour-((m.day_of_week+6)%7)*86400;
   if(!HistorySelect((datetime)(semaine+decalage),(datetime)((long)t+decalage+86400)))
      return(pause);
   ulong ids[];
   double gains[];
   long fins[];
   int n=0;
   for(int i=0; i<HistoryDealsTotal(); i++)
     {
      ulong d=HistoryDealGetTicket(i);
      long type=HistoryDealGetInteger(d,DEAL_TYPE);
      ulong id=(ulong)HistoryDealGetInteger(d,DEAL_POSITION_ID);
      if(id==0 || (type!=DEAL_TYPE_BUY && type!=DEAL_TYPE_SELL))
         continue;
      int p=-1;
      for(int j=0; j<n; j++)
         if(ids[j]==id)
            p=j;
      if(p<0)
        {
         p=n;
         n++;
         ArrayResize(ids,n);
         ArrayResize(gains,n);
         ArrayResize(fins,n);
         ids[p]=id;
         gains[p]=0;
         fins[p]=0;
        }
      gains[p]+=HistoryDealGetDouble(d,DEAL_PROFIT)+HistoryDealGetDouble(d,DEAL_SWAP)+HistoryDealGetDouble(d,DEAL_COMMISSION)+HistoryDealGetDouble(d,DEAL_FEE);
      if(HistoryDealGetInteger(d,DEAL_ENTRY)!=DEAL_ENTRY_IN)
         fins[p]=HistoryDealGetInteger(d,DEAL_TIME);
     }
   int perdusJour=0;
   int perdusSemaine=0;
   for(int j=0; j<n; j++)
     {
      if(fins[j]==0 || gains[j]>=0 || PositionSelectByTicket(ids[j]))
         continue;
      perdusSemaine++;
      if(fins[j]>=jour+decalage)
         perdusJour++;
     }
   pause="";
   if(perdusSemaine>=PertesParSemaine)
      pause=IntegerToString(perdusSemaine)+" pertes cette semaine : arret jusqu'a lundi";
   else if(perdusJour>=PertesParJour)
      pause=IntegerToString(perdusJour)+" pertes aujourd'hui : arret jusqu'a demain";
   return(pause);
  }

string Bit(bool x)
  {
   return(x ? "1" : "0");
  }

// Une suite de 0 et de 1, une par regle. Une donnee manquante donne 0.
string Verifier(int i,bool achat)
  {
   string s=noms[i];
   string g=Signal(i,achat,1,1);
   return(StringSubstr(g,0,4)+Bit(DansHoraires())+Bit(SansAnnonce(s))+StringSubstr(g,4,1)+Bit(MarcheOuvert(s))+Bit(PlaceLibre(s,0) && Pause()==""));
  }

// Tendance, cassure, resserrement, RSI, bougie. d30 et d4 : decalages des bougies cloturees a lire en M30 et en H4.
string Signal(int i,bool achat,int d30,int d4)
  {
   string s=noms[i];
   double mil4[],atr4[],rsi4[],clo4[];
   double haut[],bas[],mil[],rsi[],clo[],ouv[],hi[],lo[],atr[];
   bool tendance=false,cassure=false,resserre=false,force=false,volatil=false;
   // H4 : cloture et RSI du bon cote, et bande du milieu qui avance assez dans ce sens
   if(LireA(hBandesH4[i],0,d4,BougiesPente+1,mil4) && LireA(hAtrH4[i],0,d4,1,atr4) && LireA(hRsiH4[i],0,d4,1,rsi4) && CopyClose(s,PERIOD_H4,d4,1,clo4)==1 && atr4[0]>0)
     {
      double pente=mil4[BougiesPente]-mil4[0];
      double seuilPente=PenteMinimum*atr4[0];
      tendance=achat ? (rsi4[0]>50 && clo4[0]>mil4[BougiesPente] && pente>=seuilPente) : (rsi4[0]<50 && clo4[0]<mil4[BougiesPente] && -pente>=seuilPente);
     }
   // M30 : la derniere bougie cloturee vient de sortir de la bande
   int n=BougiesComparees+1;
   if(LireA(hBandesM30[i],1,d30,n,haut) && LireA(hBandesM30[i],2,d30,n,bas) && LireA(hBandesM30[i],0,d30,n,mil) && CopyClose(s,PERIOD_M30,d30,2,clo)==2)
     {
      int d=n-1;
      cassure=achat ? (clo[1]>haut[d] && clo[0]<=haut[d-1]) : (clo[1]<bas[d] && clo[0]>=bas[d-1]);
      // Bandes resserrees avant la cassure : chaque ecart est parmi les plus faibles
      double ecarts[];
      ArrayResize(ecarts,BougiesComparees);
      bool valide=true;
      for(int j=0; j<BougiesComparees; j++)
        {
         if(mil[j]<=0)
            valide=false;
         else
            ecarts[j]=(haut[j]-bas[j])/mil[j];
        }
      if(valide && BougiesResserrees<BougiesComparees)
        {
         double tri[];
         ArrayCopy(tri,ecarts);
         ArraySort(tri);
         double seuil=tri[(int)MathFloor((BougiesComparees-1)*SeuilResserrement/100.0)];
         resserre=true;
         for(int j=BougiesComparees-BougiesResserrees; j<BougiesComparees; j++)
            if(ecarts[j]>seuil)
               resserre=false;
        }
     }
   if(LireA(hRsiM30[i],0,d30,1,rsi))
      force=achat ? (rsi[0]>=50 && rsi[0]<=70) : (rsi[0]>=30 && rsi[0]<=50);
   // Volatilite : la bougie de cassure atteint la moyenne (ATR) d'avant, avec un corps franc dans le sens du trade
   if(LireA(hAtr[i],0,d30,2,atr) && CopyHigh(s,PERIOD_M30,d30,1,hi)==1 && CopyLow(s,PERIOD_M30,d30,1,lo)==1 && CopyOpen(s,PERIOD_M30,d30,1,ouv)==1 && CopyClose(s,PERIOD_M30,d30,1,clo)==1)
     {
      double taille=hi[0]-lo[0];
      double corps=achat ? clo[0]-ouv[0] : ouv[0]-clo[0];
      volatil=(atr[0]>0 && taille>=atr[0] && corps>=CorpsMinimum*taille-0.0000001);
     }
   return(Bit(tendance)+Bit(cassure)+Bit(resserre)+Bit(force)+Bit(volatil));
  }

string ToutBon()
  {
   string r="";
   for(int i=0; i<REGLES; i++)
      r+="1";
   return(r);
  }

//+------------------------------------------------------------------+
//| Echange avec le site                                             |
//+------------------------------------------------------------------+
string Propre(string t)
  {
   StringReplace(t,"\\"," ");
   StringReplace(t,"\"","'");
   StringReplace(t,"\r"," ");
   StringReplace(t,"\n"," ");
   return(t);
  }

// Avance du courtier sur GMT en secondes, arrondie au quart d'heure
long Decalage()
  {
   return((long)MathFloor(((double)(TimeTradeServer()-TimeGMT()))/900.0+0.5)*900);
  }

// Empreinte du compte MT5 : le site distingue deux comptes sans connaitre leur numero
string Courtier()
  {
   string s=IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN))+"/"+AccountInfoString(ACCOUNT_SERVER);
   uint h=5381;
   for(int i=0; i<StringLen(s); i++)
      h=h*33+(uint)StringGetCharacter(s,i);
   return(IntegerToString((long)h));
  }

// Positions suivies qui sont maintenant fermees, avec leur vrai resultat (frais compris)
string Fermetures()
  {
   string s="";
   if(!TerminalInfoInteger(TERMINAL_CONNECTED))
      return(s);
   for(int i=0; i<ArraySize(suivis); i++)
     {
      if(PositionSelectByTicket(suivis[i]) || !HistorySelectByPosition(suivis[i]))
         continue;
      double entre=0;
      double sorti=0;
      double gain=0;
      long fin=0;
      for(int j=0; j<HistoryDealsTotal(); j++)
        {
         ulong d=HistoryDealGetTicket(j);
         gain+=HistoryDealGetDouble(d,DEAL_PROFIT)+HistoryDealGetDouble(d,DEAL_SWAP)+HistoryDealGetDouble(d,DEAL_COMMISSION)+HistoryDealGetDouble(d,DEAL_FEE);
         if(HistoryDealGetInteger(d,DEAL_ENTRY)==DEAL_ENTRY_IN)
            entre+=HistoryDealGetDouble(d,DEAL_VOLUME);
         else
           {
            sorti+=HistoryDealGetDouble(d,DEAL_VOLUME);
            fin=HistoryDealGetInteger(d,DEAL_TIME);
           }
        }
      if(entre<=0 || sorti<entre-0.000001)
         continue;
      if(s!="")
         s+=",";
      s+="{\"t\":\""+IntegerToString((long)suivis[i])+"\",\"g\":"+DoubleToString(gain,2)+",\"f\":"+IntegerToString(fin-Decalage())+"}";
     }
   return(s);
  }

// Annonces importantes d'hier soir a demain, en heure GMT. "null" si le calendrier ne repond pas.
string Annonces()
  {
   if(annoncesVues>0 && TimeLocal()-annoncesVues<600 && annonces!="null")
      return(annonces);
   annoncesVues=TimeLocal();
   annonces="null";
   datetime t=TimeTradeServer();
   long decalage=Decalage();
   string monnaies[];
   StringSplit("USD,EUR,GBP,CHF",',',monnaies);
   string s="";
   int total=0;
   int nombre=0;
   for(int k=0; k<ArraySize(monnaies); k++)
     {
      MqlCalendarValue v[];
      int n=CalendarValueHistory(v,t-86400,t+2*86400,NULL,monnaies[k]);
      if(n<0)
         return(annonces);
      total+=n;
      for(int j=0; j<n && nombre<60; j++)
        {
         MqlCalendarEvent e;
         if(!CalendarEventById(v[j].event_id,e))
            return(annonces);
         if(e.importance!=CALENDAR_IMPORTANCE_HIGH)
            continue;
         if(s!="")
            s+=",";
         s+="{\"n\":\""+Propre(e.name)+"\",\"m\":\""+monnaies[k]+"\",\"t\":"+IntegerToString((long)v[j].time-decalage)+",\"h\":"+(e.time_mode==CALENDAR_TIMEMODE_DATETIME ? "true" : "false")+"}";
         nombre++;
        }
     }
   // Rien du tout sur trois jours pour quatre monnaies : un week-end, ou un calendrier en panne
   if(total>0 || calendrierOk)
      annonces="["+s+"]";
   return(annonces);
  }

string Etat()
  {
   string s="";
   for(int i=0; i<ArraySize(noms); i++)
     {
      MqlTick k;
      if(!SymbolInfoTick(noms[i],k))
         continue;
      int d=(int)SymbolInfoInteger(noms[i],SYMBOL_DIGITS);
      if(s!="")
         s+=",";
      s+="{\"s\":\""+Propre(noms[i])+"\",\"d\":"+IntegerToString(d)+",\"bid\":"+DoubleToString(k.bid,d)+",\"ask\":"+DoubleToString(k.ask,d)+",\"a\":\""+Verifier(i,true)+"\",\"v\":\""+Verifier(i,false)+"\",\"sa\":"+DoubleToString(StopPlan(i,true),d)+",\"sv\":"+DoubleToString(StopPlan(i,false),d)+",\"ca\":\""+CriteresDuMoment(i,true,k.ask)+"\",\"cv\":\""+CriteresDuMoment(i,false,k.bid)+"\"}";
     }
   string debut="{\"v\":16,\"c\":\""+Courtier()+"\",\"fermetures\":["+Fermetures()+"],\"reel\":";
   return(debut+(CompteReel() ? "true" : "false")+",\"blocage\":\""+Propre(Blocage())+"\",\"monnaie\":\""+Propre(AccountInfoString(ACCOUNT_CURRENCY))+"\",\"solde\":"+DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY),2)+",\"risque\":"+DoubleToString(RisquePourcent,2)+",\"gain\":"+DoubleToString(GainMinimum,2)+",\"pause\":\""+Propre(Pause())+"\",\"pas\":"+(DansHoraires() ? "3" : "20")+",\"symboles\":["+s+"],\"annonces\":"+Annonces()+",\"positions\":["+Positions()+"]"+EtatRejeu()+EtatLabo()+",\"resultats\":["+resultats+"]}");
  }

void Echanger()
  {
   dernierEchange=TimeLocal();
   if(StringLen(CodeLiaison)<20)
     {
      message="Collez le code de liaison dans CodeLiaison";
      return;
     }
   char envoi[];
   char recu[];
   string entetes;
   string corps=Etat();
   int n=StringToCharArray(corps,envoi,0,WHOLE_ARRAY,CP_UTF8);
   ArrayResize(envoi,n-1); // sans le zero final
   ResetLastError();
   int code=WebRequest("POST",AdresseSite+"/api/mt5/echange","Content-Type: application/json\r\nAuthorization: Bearer "+CodeLiaison+"\r\n",5000,envoi,recu,entetes);
   if(code==-1)
     {
      message="Site injoignable (erreur "+IntegerToString(GetLastError())+"). Autorisez l'adresse : Outils, Options, Expert Advisors, WebRequest";
      return;
     }
   if(code!=200)
     {
      message=(code==401 ? "Code de liaison refuse : creez-en un nouveau dans l'application" : "Le site repond "+IntegerToString(code));
      return;
     }
   resultats="";
   message="Relie a l'application";
   string reponse=CharArrayToString(recu,0,WHOLE_ARRAY,CP_UTF8);
   string lignes[];
   string champs[];
   ArrayResize(suivis,0);
   // SUIVRE|position,position
   int nb=StringSplit(reponse,'\n',lignes);
   if(nb>1 && StringSplit(lignes[1],'|',champs)==2 && champs[0]=="SUIVRE")
     {
      string t[];
      int m=StringSplit(champs[1],',',t);
      ArrayResize(suivis,m);
      for(int i=0; i<m; i++)
         suivis[i]=(ulong)StringToInteger(t[i]);
     }
   // ORDRE|id|symbole|achat ou vente|stop
   if(nb>0 && StringSplit(lignes[0],'|',champs)>=5 && champs[0]=="ORDRE")
     {
      Executer(champs[1],champs[2],champs[3]=="achat",StringToDouble(champs[4]));
      dernierEchange=0; // renvoie le compte rendu au prochain passage
     }
   // VUS|position,position : deja dans le journal
   for(int i=1; i<nb; i++)
      if(StringSplit(lignes[i],'|',champs)==2 && champs[0]=="VUS")
        {
         string t[];
         int m=StringSplit(champs[1],',',t);
         for(int j=0; j<m; j++)
            Retenir((ulong)StringToInteger(t[j]));
         recentes="";
        }
   // POSITION|position|symbole|unite de temps|heure GMT : photo d'entree demandee
   for(int i=1; i<nb; i++)
      if(StringSplit(lignes[i],'|',champs)==5 && champs[0]=="POSITION")
         PreparerPosition(champs[1],champs[2],champs[3],(datetime)StringToInteger(champs[4]));
   // PHOTO|id|symbole|unite de temps
   for(int i=1; i<nb; i++)
      if(StringSplit(lignes[i],'|',champs)==4 && champs[0]=="PHOTO")
         PreparerPhoto(champs[1],champs[2],champs[3],false);
   // Fin de rejeu recue par le site
   if(rejeuEtape==3)
      FinirRejeu();
   // REJEU|id|mois et ARRET|id
   for(int i=1; i<nb; i++)
     {
      if(StringSplit(lignes[i],'|',champs)==3 && champs[0]=="REJEU" && champs[1]!=rejeuId)
         LancerRejeu(champs[1],(int)StringToInteger(champs[2]));
      if(StringSplit(lignes[i],'|',champs)==2 && champs[0]=="ARRET" && champs[1]==rejeuId)
         FinirRejeu();
      if(StringSplit(lignes[i],'|',champs)==2 && champs[0]=="LABO" && champs[1]!=laboId)
         LancerLabo(champs[1]);
      if(StringSplit(lignes[i],'|',champs)==2 && champs[0]=="LABOFIN" && champs[1]==laboId)
         laboId="";
     }
  }

//+------------------------------------------------------------------+
//| Rejeu du passe                                                   |
//+------------------------------------------------------------------+
void LancerRejeu(string id,int mois)
  {
   FinirRejeu();
   if(mois<1 || mois>120)
      return;
   rejeuId=id;
   rejeuMois=mois;
   rejeuEtape=1;
   Print("Journal, rejeu : ",IntegerToString(mois)," mois");
  }

void FinirRejeu()
  {
   if(rejeuGraphique>0)
      ChartClose(rejeuGraphique);
   rejeuGraphique=0;
   rejeuGraphiqueI=-1;
   rejeuId="";
   rejeuEtape=0;
   rejeuK=0;
   rejeuVu=0;
   rejeuAttente=0;
   rejeuFait=0;
   rejeuRates=0;
   rejeuMessage="";
   ArrayResize(rejoues,0);
   for(int i=0; i<9; i++)
      rejeuFiltres[i]=0;
   for(int i=0; i<3; i++)
     {
      rejeuObjN[i]=0;
      rejeuObjG[i]=0;
      rejeuObjR[i]=0;
     }
   SymboleSuivant();
   rejeuIgnores="";
   rejeuListe=0;
   rejeuPannes=0;
   rejeuReprise=0;
   rejeuDemain=false;
   rejeuPire=0;
   rejeuCreux=0;
   ArrayResize(rejeuDevN,ArraySize(noms));
   ArrayResize(rejeuDevG,ArraySize(noms));
   ArrayResize(rejeuDevR,ArraySize(noms));
   ArrayResize(rejeuDevD,ArraySize(noms));
   for(int i=0; i<ArraySize(noms); i++)
     {
      rejeuDevN[i]=0;
      rejeuDevG[i]=0;
      rejeuDevR[i]=0;
      rejeuDevD[i]=0;
     }
   for(int i=0; i<ANNEES; i++)
     {
      rejeuAnN[i]=0;
      rejeuAnG[i]=0;
      rejeuAnR[i]=0;
     }
  }

void ContinuerRejeu()
  {
   if(rejeuEtape==1)
     {
      bool pret=HistoriquePret(rejeuK);
      if(rejeuEtape!=1)
         return;
      if(pret && !Rejouer(rejeuK))
        {
         pret=false;
         rejeuEchecs++;
         if(rejeuEchecs==3)
            RefaireIndicateurs(rejeuK);
         if(rejeuEchecs>8)
            rejeuPasser=true;
        }
      if(!pret && !rejeuPasser)
         return;
      if(!pret)
        {
         Print("Journal, rejeu : ",noms[rejeuK]," ignore, ",IntegerToString(rejeuLues)," bougies lues, ",IntegerToString(rejeuCalcul)," calculees");
         rejeuIgnores+=(rejeuIgnores!="" ? "," : "")+noms[rejeuK];
        }
      rejeuK++;
      SymboleSuivant();
      if(rejeuK<ArraySize(noms))
         return;
      Classer();
      rejeuEtape=(ArraySize(rejoues)>0 ? 2 : 3);
      if(rejeuEtape==3 && rejeuIgnores!="")
         rejeuMessage="Historique illisible pour "+rejeuIgnores;
     }
   else if(rejeuEtape==2)
      EnvoyerRejoue();
  }

// MT5 telecharge l'historique peu a peu : on attend qu'il n'avance plus
//+------------------------------------------------------------------+
//| Laboratoire                                                      |
//+------------------------------------------------------------------+
void LancerLabo(string id)
  {
   laboId=id;
   laboEtape=1;
   laboK=0;
   laboI=0;
   laboVu=0;
   laboStable=0;
   laboDepart=TimeLocal();
   laboIgnores="";
   for(int k=0; k<LABO_CASES; k++)
     {
      laboN[k]=0;
      laboG[k]=0;
      laboS[k]=0;
      laboC[k]=0;
     }
   int cases=ArraySize(noms)*TEND_VARIANTES*2;
   ArrayResize(tendN,cases);
   ArrayResize(tendG,cases);
   ArrayResize(tendS,cases);
   ArrayResize(tendC,cases);
   ArrayResize(tendW,cases);
   for(int k=0; k<cases; k++)
     {
      tendN[k]=0;
      tendG[k]=0;
      tendS[k]=0;
      tendC[k]=0;
      tendW[k]=0;
     }
   Print("Journal, laboratoire : debut");
  }

// Bandes, RSI et ATR calcules ici, avec les formules de MT5 : aucune attente des indicateurs
bool ChargerSerie(string s,ENUM_TIMEFRAMES p,int duree,int besoin,Serie &x)
  {
   x.duree=duree;
   x.n=CopyRates(s,p,0,besoin,x.r);
   int n=x.n;
   if(n<300)
      return(false);
   ArrayResize(x.mil,n);
   ArrayResize(x.haut,n);
   ArrayResize(x.bas,n);
   ArrayResize(x.rsi,n);
   ArrayResize(x.atr,n);
   double spread=0;
   int avec=0;
   double plus=0;
   double moins=0;
   double tr=0;
   for(int k=0; k<n; k++)
     {
      if(x.r[k].spread>0)
        {
         spread+=x.r[k].spread;
         avec++;
        }
      // Bandes : moyenne et ecart type des clotures
      x.mil[k]=0;
      x.haut[k]=0;
      x.bas[k]=0;
      if(k>=PeriodeBandes-1)
        {
         double m=0;
         for(int j=0; j<PeriodeBandes; j++)
            m+=x.r[k-j].close;
         m/=PeriodeBandes;
         double e=0;
         for(int j=0; j<PeriodeBandes; j++)
            e+=(x.r[k-j].close-m)*(x.r[k-j].close-m);
         e=MathSqrt(e/PeriodeBandes);
         x.mil[k]=m;
         x.haut[k]=m+EcartBandes*e;
         x.bas[k]=m-EcartBandes*e;
        }
      // RSI de Wilder
      double d=k>0 ? x.r[k].close-x.r[k-1].close : 0;
      if(k<=PeriodeRSI)
        {
         plus+=MathMax(d,0)/PeriodeRSI;
         moins+=MathMax(-d,0)/PeriodeRSI;
        }
      else
        {
         plus=(plus*(PeriodeRSI-1)+MathMax(d,0))/PeriodeRSI;
         moins=(moins*(PeriodeRSI-1)+MathMax(-d,0))/PeriodeRSI;
        }
      x.rsi[k]=plus+moins>0 ? 100*plus/(plus+moins) : 50;
      // ATR : moyenne simple de l'amplitude vraie
      tr+=Amplitude(x,k)/PeriodeATR;
      if(k>=PeriodeATR)
         tr-=Amplitude(x,k-PeriodeATR)/PeriodeATR;
      x.atr[k]=k>=PeriodeATR ? tr : 0;
     }
   if(avec>0)
      for(int k=0; k<n; k++)
         if(x.r[k].spread<=0)
            x.r[k].spread=(int)MathRound(spread/avec);
   return(true);
  }

double Amplitude(Serie &x,int k)
  {
   if(k==0)
      return(x.r[0].high-x.r[0].low);
   return(MathMax(x.r[k].high,x.r[k-1].close)-MathMin(x.r[k].low,x.r[k-1].close));
  }

// Derniere bougie deja cloturee a l'heure t
int Cloturee(Serie &x,datetime t)
  {
   int a=0;
   int b=x.n;
   while(a<b)
     {
      int m=(a+b)/2;
      if(x.r[m].time+x.duree<=t)
         a=m+1;
      else
         b=m;
     }
   return(a-1);
  }

// Tendance du plan sur la grande unite de temps
bool TendanceLabo(Serie &g,datetime t,bool achat)
  {
   int k=Cloturee(g,t);
   if(k<PeriodeBandes+BougiesPente || g.atr[k]<=0)
      return(false);
   double pente=g.mil[k]-g.mil[k-BougiesPente];
   double c=g.r[k].close;
   if(achat)
      return(g.rsi[k]>50 && c>g.mil[k] && pente>=PenteMinimum*g.atr[k]);
   return(g.rsi[k]<50 && c<g.mil[k] && -pente>=PenteMinimum*g.atr[k]);
  }

// Cassure du plan a la bougie x : 1 achat, -1 vente, 0 rien
int CassureLabo(Serie &s,Serie &g,int x)
  {
   double c=s.r[x].close;
   double avant=s.r[x-1].close;
   bool achat=(c>s.haut[x] && avant<=s.haut[x-1]);
   bool vente=(c<s.bas[x] && avant>=s.bas[x-1]);
   if(!achat && !vente)
      return(0);
   double rsi=s.rsi[x];
   if(achat ? (rsi<50 || rsi>70) : (rsi<30 || rsi>50))
      return(0);
   double taille=s.r[x].high-s.r[x].low;
   double corps=achat ? c-s.r[x].open : s.r[x].open-c;
   if(s.atr[x-1]<=0 || taille<s.atr[x-1] || corps<CorpsMinimum*taille-0.0000001 || !TendanceLabo(g,s.r[x+1].time,achat))
      return(0);
   double l[];
   ArrayResize(l,BougiesComparees);
   for(int j=0; j<BougiesComparees; j++)
     {
      int k=x-BougiesComparees+j;
      if(s.mil[k]<=0)
         return(0);
      l[j]=(s.haut[k]-s.bas[k])/s.mil[k];
     }
   double tri[];
   ArrayCopy(tri,l);
   ArraySort(tri);
   double seuil=tri[(int)MathFloor((BougiesComparees-1)*SeuilResserrement/100.0)];
   for(int j=BougiesComparees-BougiesResserrees; j<BougiesComparees; j++)
      if(l[j]>seuil)
         return(0);
   return(achat ? 1 : -1);
  }

// Stop : au-dela des extremes depuis la bougie "de", avec la marge du plan. Une vente se ferme au prix Ask
double StopLabo(Serie &s,int de,int x,bool achat,double spread)
  {
   double v=achat ? s.r[x].low : s.r[x].high;
   for(int j=de; j<x; j++)
      v=achat ? MathMin(v,s.r[j].low) : MathMax(v,s.r[j].high);
   return(achat ? v-MargeStop*s.atr[x] : v+MargeStop*s.atr[x]+spread);
  }

// Signal d'une idee a la bougie x cloturee. Rend 1, -1 ou 0, et la premiere bougie a prendre pour le stop
int SignalLabo(int idee,Serie &s,Serie &g,int x,int &de)
  {
   // 6 a 9 : plan actuel et idees 1 a 3, en M15
   if(idee>=6)
      idee-=6;
   de=x-BougiesResserrees;
   double c=s.r[x].close;
   // 0 : plan actuel. 4 et 5 : le meme plan, en H1 et en H4
   if(idee==0)
      return(laboPlan[x]);
   if(idee==4 || idee==5)
      return(CassureLabo(s,g,x));
   // 1 : dans la tendance H4, le prix revient toucher la bande du milieu puis repart
   if(idee==1)
     {
      if(s.r[x-1].close>s.mil[x-1] && s.r[x].low<=s.mil[x] && c>s.mil[x] && c>s.r[x].open && TendanceLabo(g,s.r[x+1].time,true))
         return(1);
      if(s.r[x-1].close<s.mil[x-1] && s.r[x].high>=s.mil[x] && c<s.mil[x] && c<s.r[x].open && TendanceLabo(g,s.r[x+1].time,false))
         return(-1);
      return(0);
     }
   // 2 : fausse cassure, le prix etait cloture hors de la bande et rentre : on joue le retour
   if(idee==2)
     {
      if(s.r[x-1].close>s.haut[x-1] && c<s.haut[x] && c<s.r[x].open)
         return(-1);
      if(s.r[x-1].close<s.bas[x-1] && c>s.bas[x] && c>s.r[x].open)
         return(1);
      return(0);
     }
   // 3 : cassure du plan, puis premier retour sur le niveau casse dans les 10 bougies, tenu en cloture
   for(int x0=x-1; x0>=x-10; x0--)
     {
      int a=laboPlan[x0];
      if(a==0)
         continue;
      double niveau=a>0 ? s.haut[x0] : s.bas[x0];
      for(int j=x0+1; j<x; j++)
         if(a>0 ? s.r[j].low<=niveau : s.r[j].high>=niveau)
            return(0);
      de=x0-BougiesResserrees;
      if(a>0 ? (s.r[x].low<=niveau && c>niveau) : (s.r[x].high>=niveau && c<niveau))
         return(a);
      return(0);
     }
   return(0);
  }

// Memes regles de sortie que le Rejeu. Rend la bougie de sortie, ou -1
int SortieLabo(Serie &s,int e,bool achat,double prix,double stop,double objectif,double point,double &fin)
  {
   for(int j=e; j<s.n-1; j++)
     {
      double ecart=achat ? 0 : s.r[j].spread*point;
      double ouverture=s.r[j].open+ecart;
      MqlDateTime m;
      TimeToStruct((datetime)(s.r[j].time-DecalagePasse(s.r[j].time)),m);
      if(j>e && (achat ? ouverture<=stop : ouverture>=stop))
         fin=ouverture;
      // Vendredi : tout est ferme avant 20 h GMT
      else if(j>e && ((m.day_of_week==5 && m.hour*3600+m.min*60+s.duree>72000) || s.r[j].time-s.r[j-1].time>86400))
         fin=ouverture;
      else if(achat ? s.r[j].low<=stop : s.r[j].high+ecart>=stop)
         fin=stop;
      else if(achat ? s.r[j].high>=objectif : s.r[j].low+ecart<=objectif)
         fin=objectif;
      else
         continue;
      return(j);
     }
   return(-1);
  }

void TesterIdee(string nom,int idee,Serie &s,Serie &g)
  {
   double point=SymbolInfoDouble(nom,SYMBOL_POINT);
   int sx[];
   int sens[];
   int debut[];
   int nouvelles[]; // -1 a verifier, 0 annonce proche, 1 libre
   int n=0;
   for(int x=BougiesComparees+PeriodeBandes; x<s.n-1; x++)
     {
      datetime t=s.r[x+1].time;
      // En H4, il n'y a qu'une ou deux bougies par jour dans les horaires du plan : pas de limite d'heure
      if(idee!=5 && !HeureDuPlan((datetime)(t-DecalagePasse(t))))
         continue;
      int de=0;
      int a=SignalLabo(idee,s,g,x,de);
      if(a==0)
         continue;
      ArrayResize(sx,n+1,500);
      ArrayResize(sens,n+1,500);
      ArrayResize(debut,n+1,500);
      ArrayResize(nouvelles,n+1,500);
      sx[n]=x;
      sens[n]=a;
      debut[n]=de;
      nouvelles[n]=-1;
      n++;
     }
   for(int o=0; o<3; o++)
     {
      datetime libre=0;
      for(int q=0; q<n; q++)
        {
         int x=sx[q];
         int e=x+1;
         bool achat=(sens[q]>0);
         datetime t=s.r[e].time;
         if(t<libre)
            continue;
         if(nouvelles[q]<0)
            nouvelles[q]=(SansAnnonceA(nom,t) && SansAnnonceA(nom,(datetime)(t-DecalagePasse(t)+Decalage()))) ? 1 : 0;
         if(nouvelles[q]==0)
            continue;
         double spread=s.r[e].spread*point;
         double prix=achat ? s.r[e].open+spread : s.r[e].open;
         double stop=NormalizeDouble(StopLabo(s,debut[q],x,achat,spread),(int)SymbolInfoInteger(nom,SYMBOL_DIGITS));
         double risque=achat ? prix-stop : stop-prix;
         if(stop<=0 || risque<=spread)
            continue;
         double fois=1.0+0.5*o;
         double fin=0;
         int j=SortieLabo(s,e,achat,prix,stop,achat ? prix+fois*risque : prix-fois*risque,point,fin);
         if(j<0)
            continue;
         libre=s.r[j].time;
         double gain=(achat ? fin-prix : prix-fin)/risque;
         MqlDateTime m;
         TimeToStruct(t,m);
         int k=idee*6+o*2+(m.year>=LABO_CONTROLE ? 1 : 0);
         laboN[k]++;
         if(gain>0)
            laboG[k]++;
         laboS[k]+=gain;
         laboC[k]+=gain*gain;
        }
     }
  }

// Swap d'une nuit, en ecart de prix, d'apres les conditions actuelles du courtier. Negatif : a payer.
// Un swap en points vaut pour le prix d'aujourd'hui : il est ramene au prix de l'epoque (l'or valait bien moins cher)
double SwapNuit(string s,bool achat,double prix,double actuel)
  {
   double part=actuel>0 ? prix/actuel : 1;
   double v=SymbolInfoDouble(s,achat ? SYMBOL_SWAP_LONG : SYMBOL_SWAP_SHORT);
   long mode=SymbolInfoInteger(s,SYMBOL_SWAP_MODE);
   double contrat=SymbolInfoDouble(s,SYMBOL_TRADE_CONTRACT_SIZE);
   double pas=SymbolInfoDouble(s,SYMBOL_TRADE_TICK_SIZE);
   double valeur=SymbolInfoDouble(s,SYMBOL_TRADE_TICK_VALUE);
   if(mode==SYMBOL_SWAP_MODE_POINTS)
      return(v*SymbolInfoDouble(s,SYMBOL_POINT)*part);
   if(mode==SYMBOL_SWAP_MODE_INTEREST_CURRENT || mode==SYMBOL_SWAP_MODE_INTEREST_OPEN)
      return(prix*v/100.0/360.0);
   if(mode==SYMBOL_SWAP_MODE_CURRENCY_DEPOSIT && valeur>0)
      return(v/valeur*pas*part);
   if((mode==SYMBOL_SWAP_MODE_CURRENCY_SYMBOL || mode==SYMBOL_SWAP_MODE_CURRENCY_MARGIN) && contrat>0)
      return(v*prix/contrat);
   return(0);
  }

// Suivi de tendance en journalier : entree quand la cloture depasse l'extreme des n jours precedents, stop en ATR,
// sortie quand elle depasse l'extreme oppose des m jours precedents. Pas d'objectif, positions gardees le week-end
void TesterTendance(string nom,int place,Serie &s)
  {
   int entrees[3]={20,55,100};
   int sorties[3]={10,20,50};
   double point=SymbolInfoDouble(nom,SYMBOL_POINT);
   double longue[]; // moyenne des 200 derniers jours
   ArrayResize(longue,s.n);
   double somme=0;
   for(int x=0; x<s.n; x++)
     {
      somme+=s.r[x].close;
      if(x>=200)
         somme-=s.r[x-200].close;
      longue[x]=x>=199 ? somme/200 : 0;
     }
   for(int v=0; v<TEND_VARIANTES; v++)
     {
      int n=entrees[v/4];
      int m=sorties[v/4];
      double fois=(v/2)%2==0 ? 2.0 : 3.0;
      bool filtre=(v%2==1);
      int x=201;
      while(x<s.n-1)
        {
         double c=s.r[x].close;
         double haut=s.r[x-1].high;
         double bas=s.r[x-1].low;
         for(int j=2; j<=n; j++)
           {
            haut=MathMax(haut,s.r[x-j].high);
            bas=MathMin(bas,s.r[x-j].low);
           }
         bool achat=(c>haut);
         if((!achat && c>=bas) || s.atr[x]<=0 || (filtre && (achat ? c<=longue[x] : c>=longue[x])))
           {
            x++;
            continue;
           }
         int e=x+1;
         double spread=s.r[e].spread*point;
         double prix=achat ? s.r[e].open+spread : s.r[e].open;
         double risque=fois*s.atr[x];
         double stop=achat ? prix-risque : prix+risque;
         double fin=0;
         int fini=-1;
         for(int j=e; j<s.n && fini<0; j++)
           {
            double ecart=achat ? 0 : s.r[j].spread*point;
            double o=s.r[j].open+ecart;
            if(j>e && (achat ? o<=stop : o>=stop))
              {
               fin=o;
               fini=j;
              }
            else if(achat ? s.r[j].low<=stop : s.r[j].high+ecart>=stop)
              {
               fin=stop;
               fini=j;
              }
            else if(j==s.n-1)
              {
               // Encore ouvert : compte au dernier prix
               fin=s.r[j].close+ecart;
               fini=j;
              }
            else
              {
               double limite=achat ? s.r[j-1].low : s.r[j-1].high;
               for(int q=2; q<=m; q++)
                  limite=achat ? MathMin(limite,s.r[j-q].low) : MathMax(limite,s.r[j-q].high);
               if(achat ? s.r[j].close<limite : s.r[j].close>limite)
                 {
                  fini=j+1;
                  fin=s.r[fini].open+(achat ? 0 : s.r[fini].spread*point);
                 }
              }
           }
         double nuits=(double)(s.r[fini].time-s.r[e].time)/86400.0; // le triple swap compte le week-end
         double swap=nuits*SwapNuit(nom,achat,prix,s.r[s.n-1].close)/risque;
         double gain=(achat ? fin-prix : prix-fin)/risque+swap;
         MqlDateTime d;
         TimeToStruct(s.r[e].time,d);
         int k=(place*TEND_VARIANTES+v)*2+(d.year>=TEND_CONTROLE ? 1 : 0);
         tendN[k]++;
         if(gain>0)
            tendG[k]++;
         tendS[k]+=gain;
         tendC[k]+=gain*gain;
         tendW[k]+=swap;
         x=(int)MathMax(fini,x+1);
        }
     }
  }

void PreparerPlan(Serie &s,Serie &g)
  {
   ArrayResize(laboPlan,s.n);
   for(int x=0; x<s.n; x++)
      laboPlan[x]=(x>=BougiesComparees+PeriodeBandes && x<s.n-1) ? CassureLabo(s,g,x) : 0;
  }

void ContinuerLabo()
  {
   if(laboEtape!=1)
      return;
   string s=noms[laboK];
   int jours=120*22;
   int b30=jours*48+BougiesComparees+20;
   if(laboI==0)
     {
      // Les prix arrivent par morceaux : on attend qu'ils ne bougent plus
      datetime t[];
      int vu=(int)MathMax(0,CopyTime(s,PERIOD_M30,0,b30,t))+(int)MathMax(0,CopyTime(s,PERIOD_M15,0,jours*96,t))+(int)MathMax(0,CopyTime(s,PERIOD_H1,0,jours*24,t))+(int)MathMax(0,CopyTime(s,PERIOD_H4,0,jours*6+60,t))+(int)MathMax(0,CopyTime(s,PERIOD_D1,0,TEND_JOURS,t));
      laboStable=(vu==laboVu) ? laboStable+1 : 0;
      laboVu=vu;
      bool pret=(laboStable>=5 && ChargerSerie(s,PERIOD_M30,1800,b30,lab30) && ChargerSerie(s,PERIOD_M15,900,jours*96,lab15) && ChargerSerie(s,PERIOD_H1,3600,jours*24,lab60) && ChargerSerie(s,PERIOD_H4,14400,jours*6+60,lab240) && ChargerSerie(s,PERIOD_D1,86400,TEND_JOURS,labJour));
      if(!pret)
        {
         if(TimeLocal()-laboDepart<=900)
            return;
         laboIgnores+=(laboIgnores!="" ? "," : "")+s;
         laboI=LABO_IDEES;
        }
      else
        {
         PreparerPlan(lab30,lab240);
        }
     }
   if(laboI<LABO_IDEES)
     {
      if(laboI==4)
         TesterIdee(s,4,lab60,lab240);
      else if(laboI==5)
         TesterIdee(s,5,lab240,labJour);
      else if(laboI==10)
         TesterTendance(s,laboK,labJour);
      else if(laboI>=6)
        {
         if(laboI==6)
            PreparerPlan(lab15,lab240);
         TesterIdee(s,laboI,lab15,lab240);
        }
      else
         TesterIdee(s,laboI,lab30,lab240);
      laboI++;
     }
   if(laboI<LABO_IDEES)
      return;
   laboI=0;
   laboK++;
   laboVu=0;
   laboStable=0;
   laboDepart=TimeLocal();
   if(laboK>=ArraySize(noms))
     {
      laboEtape=3;
      Print("Journal, laboratoire : fini");
     }
  }

string EtatLabo()
  {
   if(laboId=="")
      return("");
   string s="";
   if(laboEtape==3)
      for(int k=0; k<LABO_CASES; k++)
         s+=(k>0 ? ",[" : "[")+IntegerToString(laboN[k])+","+IntegerToString(laboG[k])+","+DoubleToString(laboS[k],2)+","+DoubleToString(laboC[k],2)+"]";
   string v="";
   if(laboEtape==3)
      for(int k=0; k<ArraySize(tendN) && k<192; k++)
         v+=(k>0 ? ",[" : "[")+IntegerToString(tendN[k])+","+IntegerToString(tendG[k])+","+DoubleToString(tendS[k],2)+","+DoubleToString(tendC[k],2)+","+DoubleToString(tendW[k],2)+"]";
   return(",\"labo\":{\"id\":\""+laboId+"\",\"e\":"+IntegerToString(laboEtape)+",\"k\":"+IntegerToString(laboK)+",\"i\":"+IntegerToString(laboI)+",\"w\":\""+Propre(laboIgnores)+"\",\"r\":["+s+"],\"t\":["+v+"]}");
  }

void SymboleSuivant()
  {
   rejeuVu=0;
   rejeuStable=0;
   rejeuAttente=0;
   rejeuBloque=0;
   rejeuEchecs=0;
   rejeuUtile=0;
   rejeuCalcul=0;
   rejeuLues=0;
   rejeuDepart=TimeLocal();
   rejeuPasser=false;
  }

bool HistoriquePret(int i)
  {
   datetime t[];
   int besoin=rejeuMois*22*48+BougiesComparees+20;
   int besoinH4=rejeuMois*22*6+60;
   long maxi=TerminalInfoInteger(TERMINAL_MAXBARS);
   if(maxi>0 && maxi<besoin)
     {
      rejeuMessage="MT5 garde trop peu de bougies. Dans MT5 : Outils, Options, Graphiques, mettez Max. barres sur Unlimited, puis fermez et rouvrez MT5";
      rejeuEtape=3;
      return(false);
     }
   int n=CopyTime(noms[i],PERIOD_M30,0,besoin,t);
   int h=CopyTime(noms[i],PERIOD_H4,0,besoinH4,t);
   rejeuAttente++;
   // Le courtier envoie les prix anciens par morceaux : on attend que le nombre de bougies ne bouge plus
   int vu=(int)MathMax(0,n)+(int)MathMax(0,h);
   if(vu==rejeuVu)
      rejeuStable++;
   else
      rejeuStable=0;
   rejeuVu=vu;
   bool complet=((n>=besoin && h>=besoinH4) || (n>0 && h>0 && rejeuStable>=(rejeuMois>24 ? 10 : 3)));
   int c30=(int)MathMin(BarsCalculated(hBandesM30[i]),MathMin(BarsCalculated(hRsiM30[i]),BarsCalculated(hAtr[i])));
   int c4=(int)MathMin(BarsCalculated(hBandesH4[i]),MathMin(BarsCalculated(hRsiH4[i]),BarsCalculated(hAtrH4[i])));
   bool avance=(c30>rejeuCalcul);
   rejeuLues=(int)MathMax(0,n);
   rejeuCalcul=(int)MathMax(0,c30);
   if(complet && c30>=n && c4>=h)
     {
      rejeuUtile=n;
      return(true);
     }
   if(complet && !avance)
     {
      rejeuBloque++;
      if(rejeuBloque%10==0)
         RefaireIndicateurs(i);
      // Toujours en retard apres plusieurs essais : on garde la partie deja calculee, la plus recente
      if(rejeuBloque>=45)
        {
         int utile=(int)MathMin(n,c30);
         int k4=(int)MathMin(h,c4)-30;
         int k=k4>0 ? iBarShift(noms[i],PERIOD_M30,iTime(noms[i],PERIOD_H4,k4),false) : -1;
         utile=(int)MathMin(utile,k);
         if(utile>=2000)
           {
            rejeuUtile=utile;
            return(true);
           }
        }
     }
   // Delai depasse : les autres symboles passent quand meme
   if(rejeuAttente>(rejeuMois>24 && vu>0 ? 400 : 60) || TimeLocal()-rejeuDepart>(rejeuMois>24 ? 1800 : 600))
      rejeuPasser=true;
   return(false);
  }

// Heure d'ete europeenne, suivie par le serveur de la plupart des courtiers
bool Ete(datetime t)
  {
   MqlDateTime m;
   TimeToStruct(t,m);
   datetime debut=DernierDimanche(m.year,3);
   datetime fin=DernierDimanche(m.year,10);
   return(t>=debut && t<fin);
  }

datetime DernierDimanche(int annee,int mois)
  {
   datetime t=StringToTime(IntegerToString(annee)+"."+(mois==3 ? "03" : "10")+".31 01:00");
   MqlDateTime m;
   TimeToStruct(t,m);
   return(t-m.day_of_week*86400);
  }

// Avance du serveur sur GMT a une date passee
long DecalagePasse(datetime t)
  {
   return(Decalage()+(Ete(t) ? 3600 : 0)-(Ete(TimeTradeServer()) ? 3600 : 0));
  }

// Cherche les signaux du plan sur un symbole. Faux si une bougie s'est ouverte pendant la lecture.
bool Rejouer(int i)
  {
   string s=noms[i];
   MqlRates r[];
   double haut[];
   double bas[];
   int n=CopyRates(s,PERIOD_M30,0,rejeuUtile,r);
   if(n<BougiesComparees+20 || !Lire(hBandesM30[i],1,n-1,haut) || !Lire(hBandesM30[i],2,n-1,bas))
      return(false);
   double point=SymbolInfoDouble(s,SYMBOL_POINT);
   int avant=ArraySize(rejoues);
   // Les vieilles bougies n'ont parfois pas de spread : on met le spread moyen des autres, sinon le passe serait trop beau
   double somme=0;
   int avec=0;
   for(int x=0; x<n; x++)
      if(r[x].spread>0)
        {
         somme+=r[x].spread;
         avec++;
        }
   if(avec>0)
      for(int x=0; x<n; x++)
         if(r[x].spread<=0)
            r[x].spread=(int)MathRound(somme/avec);
   int f[9];
   for(int j=0; j<9; j++)
      f[j]=0;
   int objN[3];
   int objG[3];
   double objR[3];
   for(int j=0; j<3; j++)
     {
      objN[j]=0;
      objG[j]=0;
      objR[j]=0;
     }
   datetime libre=0;
   // r[n-1] est la bougie en cours ; la cassure x se termine a l'ouverture de x+1
   for(int x=BougiesComparees+2; x<n-1; x++)
     {
      bool achat=(r[x].close>haut[x] && r[x-1].close<=haut[x-1]);
      bool vente=(r[x].close<bas[x] && r[x-1].close>=bas[x-1]);
      if(!achat && !vente)
         continue;
      f[0]++;
      datetime t=r[x+1].time;
      long decalage=DecalagePasse(t);
      if(!HeureDuPlan((datetime)(t-decalage)))
         continue;
      f[1]++;
      int d30=n-1-x;
      int d4=iBarShift(s,PERIOD_H4,t,false);
      if(d4<0)
         continue;
      if(iTime(s,PERIOD_H4,d4)+14400>t)
         d4++;
      string g=Signal(i,achat,d30,d4);
      if(StringSubstr(g,0,1)!="1")
         continue;
      f[2]++;
      if(StringSubstr(g,2,1)!="1")
         continue;
      f[3]++;
      if(StringSubstr(g,3,1)!="1")
         continue;
      f[4]++;
      if(StringSubstr(g,4,1)!="1" || StringSubstr(g,1,1)!="1")
         continue;
      f[5]++;
      // Le calendrier peut dater le passe avec l'avance actuelle du serveur : les deux heures sont verifiees
      if(!SansAnnonceA(s,t) || !SansAnnonceA(s,(datetime)(t-decalage+Decalage())))
         continue;
      f[6]++;
      if(t<libre)
         continue;
      f[7]++;
      Rejoue y;
      y.i=i;
      y.achat=achat;
      y.bougie=r[x].time;
      y.entree=t;
      if(!Denouer(y,r,x+1,n,d30,point,GainMinimum))
         continue;
      for(int j=0; j<3; j++)
        {
         Rejoue z=y;
         if(!Denouer(z,r,x+1,n,d30,point,1.0+0.5*j))
            continue;
         objN[j]++;
         if(z.gain>0)
            objG[j]++;
         objR[j]+=z.gain;
        }
      f[8]++;
      libre=y.sortie;
      y.deja=false;
      y.criteres=Criteres(i,achat,d30,d4,r[x].high-r[x].low,y.prix,y.stop);
      y.mesures=Mesures(i,achat,d30,d4,r[x].high-r[x].low,MathAbs(r[x].close-r[x].open));
      int k=ArraySize(rejoues);
      ArrayResize(rejoues,k+1,200);
      rejoues[k]=y;
     }
   // Une nouvelle bougie s'est ouverte pendant le calcul : tout est decale, on recommence
   datetime derniereBougie[];
   if(CopyTime(s,PERIOD_M30,0,1,derniereBougie)==1 && derniereBougie[0]!=r[n-1].time)
     {
      ArrayResize(rejoues,avant);
      return(false);
     }
   rejeuDevD[i]=(long)r[BougiesComparees+2].time;
   for(int j=0; j<9; j++)
      rejeuFiltres[j]+=f[j];
   for(int j=0; j<3; j++)
     {
      rejeuObjN[j]+=objN[j];
      rejeuObjG[j]+=objG[j];
      rejeuObjR[j]+=objR[j];
     }
   return(true);
  }

// Suit le trade jusqu'au stop, a l'objectif ou au vendredi 20h GMT. Faux s'il n'est pas fini.
bool Denouer(Rejoue &y,MqlRates &r[],int e,int n,int d30,double point,double fois)
  {
   double spread=r[e].spread*point;
   y.prix=y.achat ? r[e].open+spread : r[e].open;
   y.stop=StopA(y.i,y.achat,d30,spread);
   double risque=y.achat ? y.prix-y.stop : y.stop-y.prix;
   if(y.stop<=0 || risque<=spread)
      return(false);
   y.objectif=y.achat ? y.prix+fois*risque : y.prix-fois*risque;
   for(int j=e; j<n-1; j++)
     {
      double ecart=y.achat ? 0 : r[j].spread*point; // une vente se ferme au prix Ask
      double ouverture=r[j].open+ecart;
      MqlDateTime m;
      TimeToStruct((datetime)(r[j].time-DecalagePasse(r[j].time)),m);
      y.fin=0;
      if(j>e && (y.achat ? ouverture<=y.stop : ouverture>=y.stop))
         y.fin=ouverture;
      else if(j>e && ((m.day_of_week==5 && m.hour>=20) || r[j].time-r[j-1].time>86400))
         y.fin=ouverture;
      // Stop et objectif dans la meme bougie : on retient le stop
      else if(y.achat ? r[j].low<=y.stop : r[j].high+ecart>=y.stop)
         y.fin=y.stop;
      else if(y.achat ? r[j].high>=y.objectif : r[j].low+ecart<=y.objectif)
         y.fin=y.objectif;
      if(y.fin>0)
        {
         y.sortie=r[j].time;
         y.gain=(y.achat ? y.fin-y.prix : y.prix-y.fin)/risque;
         return(true);
        }
     }
   return(false);
  }

// Mesures du signal, pour le decrire sans IA : RSI H4, pente en ATR, RSI M30, taille en ATR, corps en %
string Mesures(int i,bool achat,int d30,int d4,double taille,double corps)
  {
   double m4[],a4[],r4[],r30[],a30[];
   if(!LireA(hBandesH4[i],0,d4,BougiesPente+1,m4) || !LireA(hAtrH4[i],0,d4,1,a4) || !LireA(hRsiH4[i],0,d4,1,r4) || !LireA(hRsiM30[i],0,d30,1,r30) || !LireA(hAtr[i],0,d30,2,a30))
      return("0|0|0|0|0");
   return(DoubleToString(r4[0],1)+"|"+DoubleToString((m4[BougiesPente]-m4[0])/a4[0],2)+"|"+DoubleToString(r30[0],1)+"|"+DoubleToString(taille/a30[0],2)+"|"+DoubleToString(taille>0 ? corps/taille*100 : 0,0));
  }

// Les plus recents d'abord, REJEU_MAX au plus
// Place devant le prix, en fois l'objectif : sommets (achat) ou creux (vente) H4 des 30 derniers jours, plus hauts
// ou plus bas que les 3 bougies de chaque cote. 9.99 : aucun niveau. -1 : illisible. d4 : derniere bougie H4 cloturee
double Espace(int i,bool achat,int d4,double prix,double objectif)
  {
   double r[];
   int n=186;
   int lus=achat ? CopyHigh(noms[i],PERIOD_H4,d4,n,r) : CopyLow(noms[i],PERIOD_H4,d4,n,r);
   if(lus!=n || objectif<=0)
      return(-1);
   double x=9.99;
   for(int j=3; j<n-3; j++)
     {
      double ecart=achat ? r[j]-prix : prix-r[j];
      if(ecart<=0)
         continue;
      bool net=true;
      for(int k=1; k<=3 && net; k++)
         net=achat ? (r[j]>r[j-k] && r[j]>=r[j+k]) : (r[j]<r[j-k] && r[j]<=r[j+k]);
      if(net)
         x=MathMin(x,ecart/objectif);
     }
   return(x);
  }

// Criteres 6, 7, 10 et 9 : pente H4 et taille en ATR, espace libre, distance du stop en ATR
string Criteres(int i,bool achat,int d30,int d4,double taille,double prix,double stop)
  {
   double m4[],a4[],a30[];
   if(stop<=0 || !LireA(hBandesH4[i],0,d4,BougiesPente+1,m4) || !LireA(hAtrH4[i],0,d4,1,a4) || !LireA(hAtr[i],0,d30,2,a30) || a4[0]<=0 || a30[0]<=0)
      return("");
   double risque=MathAbs(prix-stop);
   return(DoubleToString((m4[BougiesPente]-m4[0])/a4[0],2)+"|"+DoubleToString(taille/a30[0],2)+"|"+DoubleToString(Espace(i,achat,d4,prix,risque*GainMinimum),2)+"|"+DoubleToString(risque/a30[0],2));
  }

// Les memes criteres sur la derniere bougie M30 cloturee
string CriteresDuMoment(int i,bool achat,double prix)
  {
   double h[],b[];
   if(CopyHigh(noms[i],PERIOD_M30,1,1,h)!=1 || CopyLow(noms[i],PERIOD_M30,1,1,b)!=1)
      return("");
   return(Criteres(i,achat,1,1,h[0]-b[0],prix,StopPlan(i,achat)));
  }

void Classer()
  {
   int n=ArraySize(rejoues);
   for(int a=1; a<n; a++)
     {
      Rejoue y=rejoues[a];
      int b=a-1;
      while(b>=0 && rejoues[b].entree<y.entree)
        {
         rejoues[b+1]=rejoues[b];
         b--;
        }
      rejoues[b+1]=y;
     }
   // Resultats de tous les trades, du plus ancien au plus recent
   double total=0;
   double sommet=0;
   int suite=0;
   for(int a=n-1; a>=0; a--)
     {
      MqlDateTime m;
      TimeToStruct(rejoues[a].entree,m);
      int an=(int)MathMax(0,MathMin(ANNEES-1,m.year-2000));
      int i=rejoues[a].i;
      double g=rejoues[a].gain;
      rejeuDevN[i]++;
      rejeuAnN[an]++;
      rejeuDevR[i]+=g;
      rejeuAnR[an]+=g;
      total+=g;
      sommet=MathMax(sommet,total);
      rejeuCreux=MathMax(rejeuCreux,sommet-total);
      if(g>0)
        {
         rejeuDevG[i]++;
         rejeuAnG[an]++;
         suite=0;
        }
      else
         suite++;
      rejeuPire=(int)MathMax(rejeuPire,suite);
     }
   if(n>REJEU_MAX)
     {
      n=REJEU_MAX;
      ArrayResize(rejoues,n);
     }
   // Un paquet par jour, du plus recent au plus ancien. Dans un paquet, les photos sont rangees par symbole :
   // le graphique n'est ouvert qu'une fois pour chacun
   for(int a=1; a<n; a++)
     {
      Rejoue y=rejoues[a];
      int debut=a-a%REJEU_JOUR;
      int b=a-1;
      while(b>=debut && rejoues[b].i>y.i)
        {
         rejoues[b+1]=rejoues[b];
         b--;
        }
      rejoues[b+1]=y;
     }
  }

// Un graphique par symbole, sans rien qui montre le prix d'aujourd'hui
bool OuvrirGraphique(int i)
  {
   if(rejeuGraphiqueI==i && rejeuGraphique>0)
      return(true);
   if(rejeuGraphique>0)
      ChartClose(rejeuGraphique);
   rejeuGraphiqueI=i;
   rejeuGraphique=ChartOpen(noms[i],PERIOD_M30);
   if(rejeuGraphique<=0)
      return(false);
   ChartSetInteger(rejeuGraphique,CHART_MODE,CHART_CANDLES);
   ChartSetInteger(rejeuGraphique,CHART_AUTOSCROLL,false);
   ChartSetInteger(rejeuGraphique,CHART_SHIFT,false);
   ChartSetInteger(rejeuGraphique,CHART_SHOW_GRID,false);
   ChartSetInteger(rejeuGraphique,CHART_SHOW_BID_LINE,false);
   ChartSetInteger(rejeuGraphique,CHART_SHOW_ASK_LINE,false);
   ChartSetInteger(rejeuGraphique,CHART_SHOW_LAST_LINE,false);
   ChartSetInteger(rejeuGraphique,CHART_SHOW_OHLC,false);
   ChartSetInteger(rejeuGraphique,CHART_SHOW_TRADE_LEVELS,false);
   ChartSetInteger(rejeuGraphique,CHART_FOREGROUND,false);
   ChartSetInteger(rejeuGraphique,CHART_SCALE,3);
   ChartIndicatorAdd(rejeuGraphique,0,hBandesM30[i]);
   ChartIndicatorAdd(rejeuGraphique,1,hRsiM30[i]);
   return(true);
  }

// La bougie voulue est-elle bien celle qui cloture hors de la bande ?
bool EstCassure(Rejoue &y,int v)
  {
   MqlRates r[];
   double b[];
   if(v<1 || CopyRates(noms[y.i],PERIOD_M30,v,2,r)!=2 || !LireA(hBandesM30[y.i],(y.achat ? 1 : 2),v,2,b) || r[1].time!=y.bougie)
      return(false);
   return(y.achat ? r[1].close>b[1] && r[0].close<=b[0] : r[1].close<b[1] && r[0].close>=b[0]);
  }

// Cale l'echelle des prix sur les seules bougies de la photo, sans la suite
bool CalerEchelle(int i,int voulu,int barres)
  {
   double hi[],lo[],haut[],bas[];
   if(CopyHigh(noms[i],PERIOD_M30,voulu,barres,hi)!=barres || CopyLow(noms[i],PERIOD_M30,voulu,barres,lo)!=barres || !LireA(hBandesM30[i],1,voulu,barres,haut) || !LireA(hBandesM30[i],2,voulu,barres,bas))
      return(false);
   double x=hi[0];
   double n=lo[0];
   for(int j=0; j<barres; j++)
     {
      x=MathMax(x,MathMax(hi[j],haut[j]));
      n=MathMin(n,MathMin(lo[j],bas[j]));
     }
   double marge=(x-n)*0.05;
   if(marge<=0)
      return(false);
   ChartSetInteger(rejeuGraphique,CHART_SCALEFIX,true);
   ChartSetDouble(rejeuGraphique,CHART_FIXED_MAX,x+marge);
   ChartSetDouble(rejeuGraphique,CHART_FIXED_MIN,n-marge);
   return(true);
  }

int Octets(char &b[],int k,int n)
  {
   int x=0;
   for(int j=n-1; j>=0; j--)
      x=x*256+((int)b[k+j]&255);
   return(x);
  }

// Lit une image BMP de MT5 : un nombre rouge-vert-bleu par pixel, premiere ligne en haut
bool LirePixels(char &bmp[],int &px[],int &l,int &h)
  {
   if(ArraySize(bmp)<60 || Octets(bmp,0,2)!=19778)
      return(false);
   int debut=Octets(bmp,10,4);
   l=Octets(bmp,18,4);
   h=Octets(bmp,22,4);
   int o=Octets(bmp,28,2)/8;
   bool envers=(h<0); // hauteur negative : premiere ligne en haut
   if(envers)
      h=-h;
   int pas=(l*o+3)/4*4;
   if((o!=3 && o!=4) || l<200 || h<100 || ArraySize(bmp)<debut+pas*h)
      return(false);
   ArrayResize(px,l*h);
   for(int y=0; y<h; y++)
     {
      int ligne=debut+(envers ? y : h-1-y)*pas;
      for(int x=0; x<l; x++)
        {
         int k=ligne+x*o;
         px[y*l+x]=((int)bmp[k+2]&255)*65536+((int)bmp[k+1]&255)*256+((int)bmp[k]&255);
        }
     }
   return(true);
  }

int FondDe(long g)
  {
   int fond=(int)ChartGetInteger(g,CHART_COLOR_BACKGROUND);
   return((fond&255)*65536+(fond&65280)+((fond>>16)&255)); // MT5 range les couleurs bleu, vert, rouge
  }

int BordDroit(int &px[],int l,int h,int debut,int fond)
  {
   for(int x=debut; x<l; x++)
     {
      int plein=0;
      for(int y=5; y<h-40; y++)
         if(px[y*l+x]!=fond)
            plein++;
      if(plein>=(h-45)*9/10)
         return(x);
     }
   return(l);
  }

// Les lignes horizontales tracees a la main, sur les prix comme sur le RSI, sont cachees le temps de la photo
string cacheNoms[];
long cachePeriodes[];
void CacherLignes(long g)
  {
   ArrayResize(cacheNoms,0);
   ArrayResize(cachePeriodes,0);
   int total=ObjectsTotal(g,-1,-1);
   for(int k=0; k<total; k++)
     {
      string nom=ObjectName(g,k,-1,-1);
      if(nom=="" || ObjectGetInteger(g,nom,OBJPROP_TYPE)!=OBJ_HLINE)
         continue;
      int n=ArraySize(cacheNoms);
      ArrayResize(cacheNoms,n+1);
      ArrayResize(cachePeriodes,n+1);
      cacheNoms[n]=nom;
      cachePeriodes[n]=ObjectGetInteger(g,nom,OBJPROP_TIMEFRAMES);
      ObjectSetInteger(g,nom,OBJPROP_TIMEFRAMES,OBJ_NO_PERIODS);
     }
  }

void RemettreLignes(long g)
  {
   for(int k=0; k<ArraySize(cacheNoms); k++)
      ObjectSetInteger(g,cacheNoms[k],OBJPROP_TIMEFRAMES,cachePeriodes[k]);
   ArrayResize(cacheNoms,0);
   ArrayResize(cachePeriodes,0);
   ChartRedraw(g);
  }

// Garde la vraie photo de MT5 jusqu'a la colonne "coupe", puis l'echelle des prix. Tout ce qui est entre les deux
// (la suite du marche) est retire de l'image, et la valeur actuelle du RSI aussi.
bool CouperApres(char &bmp[],int coupe,char &image[])
  {
   int px[];
   int l=0;
   int h=0;
   if(!LirePixels(bmp,px,l,h) || l<=coupe)
      return(false);
   int fond=FondDe(rejeuGraphique);
   int bord=BordDroit(px,l,h,coupe,fond);
   // Separation entre les prix et le RSI : derniere ligne pleine avant le bas
   int rsi=0;
   for(int y=h/3; y<h*4/5; y++)
     {
      int plein=0;
      for(int x=2; x<coupe; x++)
         if(px[y*l+x]!=fond)
            plein++;
      if(plein>=(coupe-2)*9/10)
         rsi=y;
     }
   if(rsi==0)
      return(false);
   for(int y=rsi+2; y<rsi+28 && y<h; y++)
      for(int x=2; x<150 && x<coupe; x++)
         px[y*l+x]=fond;
   // Sous le graphique, a droite : la date qui suit la cassure n'a rien a faire sur la photo
   int bas=h;
   for(int y=h*4/5; y<h-5; y++)
     {
      int plein=0;
      for(int x=2; x<coupe; x++)
         if(px[y*l+x]!=fond)
            plein++;
      if(plein>=(coupe-2)*9/10)
         bas=y;
     }
   for(int y=bas+1; y<h; y++)
      for(int x=bord; x<l; x++)
         px[y*l+x]=fond;
   int w=coupe+l-bord;
   uchar brut[];
   ArrayResize(brut,h*(w*3+1));
   int n=0;
   for(int y=0; y<h; y++)
     {
      brut[n]=0;
      n++;
      for(int x=0; x<w; x++)
        {
         int c=px[y*l+(x<coupe ? x : bord+x-coupe)];
         brut[n]=(uchar)((c>>16)&255);
         brut[n+1]=(uchar)((c>>8)&255);
         brut[n+2]=(uchar)(c&255);
         n+=3;
        }
     }
   return(FairePng(brut,w,h,image));
  }

// ---- Fichier PNG
void AjouterOctets(uchar &a[],int &n,const uchar &b[],int nb)
  {
   ArrayResize(a,n+nb,65536);
   for(int k=0; k<nb; k++)
      a[n+k]=b[k];
   n+=nb;
  }

void AjouterNombre(uchar &a[],int &n,uint x)
  {
   ArrayResize(a,n+4,65536);
   for(int k=0; k<4; k++)
      a[n+k]=(uchar)((x>>(24-8*k))&255);
   n+=4;
  }

// Un morceau de PNG : taille, nom, contenu, controle
void Morceau(uchar &a[],int &n,string nom,const uchar &b[],int nb)
  {
   AjouterNombre(a,n,(uint)nb);
   int debut=n;
   ArrayResize(a,n+4,65536);
   for(int k=0; k<4; k++)
      a[n+k]=(uchar)StringGetCharacter(nom,k);
   n+=4;
   AjouterOctets(a,n,b,nb);
   uint crc=0xFFFFFFFF;
   for(int k=debut; k<n; k++)
     {
      crc^=a[k];
      for(int j=0; j<8; j++)
         crc=((crc&1)==1 ? (crc>>1)^0xEDB88320 : crc>>1);
     }
   AjouterNombre(a,n,crc^0xFFFFFFFF);
  }

bool FairePng(uchar &brut[],int l,int h,char &image[])
  {
   uchar cle[];
   uchar zip[];
   uchar m[];
   uint s1=1;
   uint s2=0;
   int taille=ArraySize(brut);
   for(int k=0; k<taille; k++)
     {
      s1=(s1+brut[k])%65521;
      s2=(s2+s1)%65521;
     }
   uint adler=s2*65536+s1;
   ArrayResize(cle,0);
   int nz=CryptEncode(CRYPT_ARCH_ZIP,brut,cle,zip);
   if(nz<10)
      return(false);
   // Certaines versions rendent la compression sans son entete : on l'ajoute
   uint finZip=(uint)zip[nz-4]*16777216+(uint)zip[nz-3]*65536+(uint)zip[nz-2]*256+(uint)zip[nz-1];
   uchar idat[];
   int ni=0;
   if(((uint)zip[0]&15)==8 && ((uint)zip[0]*256+zip[1])%31==0 && finZip==adler)
      AjouterOctets(idat,ni,zip,nz);
   else
     {
      ArrayResize(idat,2);
      idat[0]=0x78;
      idat[1]=0x01;
      ni=2;
      AjouterOctets(idat,ni,zip,nz);
      AjouterNombre(idat,ni,adler);
     }
   int n=8;
   uchar png[];
   ArrayResize(png,8,65536);
   png[0]=137;
   png[1]=80;
   png[2]=78;
   png[3]=71;
   png[4]=13;
   png[5]=10;
   png[6]=26;
   png[7]=10;
   int nm=0;
   AjouterNombre(m,nm,(uint)l);
   AjouterNombre(m,nm,(uint)h);
   ArrayResize(m,13);
   m[8]=8;
   m[9]=2;
   m[10]=0;
   m[11]=0;
   m[12]=0;
   Morceau(png,n,"IHDR",m,13);
   Morceau(png,n,"IDAT",idat,ni);
   Morceau(png,n,"IEND",m,0);
   ArrayResize(image,n);
   for(int k=0; k<n; k++)
      image[k]=(char)png[k];
   return(true);
  }

// Vraie photo de MT5 dont la derniere bougie est "voulu". 0 : pas encore prete, 1 : faite, -1 : impossible
int PhotoPassee(int i,int voulu,char &image[])
  {
   if(voulu<1 || !OuvrirGraphique(i))
      return(-1);
   int premiere=(int)ChartGetInteger(rejeuGraphique,CHART_FIRST_VISIBLE_BAR);
   int visibles=(int)ChartGetInteger(rejeuGraphique,CHART_VISIBLE_BARS);
   int parBougie=8; // pixels par bougie a l'echelle 3
   if(ChartGetInteger(rejeuGraphique,CHART_WIDTH_IN_BARS)>0)
      parBougie=(int)MathMax(1,MathRound((double)ChartGetInteger(rejeuGraphique,CHART_WIDTH_IN_PIXELS)/(double)ChartGetInteger(rejeuGraphique,CHART_WIDTH_IN_BARS)));
   int barres=(int)MathMax(40,MathFloor(800.0/parBougie));
   // Un graphique large ne peut pas montrer une bougie recente aussi pres du bord gauche
   int cible=(int)MathMax(voulu+barres-1,visibles-1);
   rejeuAttente++;
   if(rejeuAttente<2 || premiere!=cible)
     {
      if(rejeuAttente>8)
         return(-1);
      // Deux essais depuis la fin du graphique, puis une correction depuis la position actuelle
      if(rejeuAttente<=2)
         ChartNavigate(rejeuGraphique,CHART_END,-(int)MathMax(0,cible-visibles+1));
      else
         ChartNavigate(rejeuGraphique,CHART_CURRENT_POS,premiere-cible);
      ChartRedraw(rejeuGraphique);
      return(0);
     }
   barres=cible-voulu+1;
   int largeur=barres*parBougie+200;
   if(largeur>2400 || !CalerEchelle(i,voulu,barres))
      return(-1);
   char bmp[];
   if(!PrendreImage(rejeuGraphique,FICHIER_BMP,largeur,560,ALIGN_LEFT,bmp) || !CouperApres(bmp,(barres-1)*parBougie+parBougie*3/4,image))
      return(rejeuAttente>8 ? -1 : 0);
   return(1);
  }

//+------------------------------------------------------------------+
//| Trades ouverts a la main : le journal les inscrit tout seul      |
//+------------------------------------------------------------------+
bool DejaVu(ulong p)
  {
   for(int i=0; i<ArraySize(vus); i++)
      if(vus[i]==p)
         return(true);
   return(false);
  }

// Une position sans stop reste envoyee : son risque sera connu quand le stop sera place
void Retenir(ulong p)
  {
   if(p==0 || DejaVu(p) || (PositionSelectByTicket(p) && PositionGetDouble(POSITION_SL)<=0))
      return;
   int n=ArraySize(vus);
   ArrayResize(vus,n+1,50);
   vus[n]=p;
  }

// Unite de temps du graphique ouvert sur ce symbole ; M30, celle du plan, passe en premier
string UniteDe(string s)
  {
   string u="";
   for(long g=ChartFirst(); g>=0; g=ChartNext(g))
     {
      if(ChartSymbol(g)!=s || g==rejeuGraphique || g==photoGraphique)
         continue;
      if(ChartPeriod(g)==PERIOD_M30)
         return("M30");
      if(u=="")
         u=StringSubstr(EnumToString(ChartPeriod(g)),7,-1);
     }
   return(u=="" ? "M30" : u);
  }

string UnePosition(ulong p,string s,bool achat,double lots,double prix,double stop,double objectif,datetime t,bool fermee)
  {
   int d=(int)SymbolInfoInteger(s,SYMBOL_DIGITS);
   double perte=0;
   if(stop<=0 || !OrderCalcProfit((achat ? ORDER_TYPE_BUY : ORDER_TYPE_SELL),s,lots,prix,stop,perte) || perte>0)
      perte=0;
   string unite=fermee ? "M30" : UniteDe(s);
   // Criteres 6 a 10 au moment de l'entree
   string c="";
   int i=-1;
   for(int j=0; j<ArraySize(noms); j++)
      if(noms[j]==s)
         i=j;
   int d30=i<0 ? -1 : iBarShift(s,PERIOD_M30,t,false);
   int d4=i<0 ? -1 : iBarShift(s,PERIOD_H4,t,false);
   double h[],b[];
   if(unite=="M30" && d30>=0 && d4>=0 && CopyHigh(s,PERIOD_M30,d30+1,1,h)==1 && CopyLow(s,PERIOD_M30,d30+1,1,b)==1)
      c=Criteres(i,achat,d30+1,d4+1,h[0]-b[0],prix,stop);
   return("{\"t\":\""+IntegerToString((long)p)+"\",\"s\":\""+Propre(s)+"\",\"a\":"+(achat ? "true" : "false")+",\"v\":"+DoubleToString(lots,2)+",\"p\":"+DoubleToString(prix,d)+",\"sl\":"+DoubleToString(stop,d)+",\"tp\":"+DoubleToString(objectif,d)+",\"h\":"+IntegerToString((long)t-Decalage())+",\"r\":"+DoubleToString(-perte,2)+",\"f\":"+(fermee ? "true" : "false")+",\"u\":\""+unite+"\",\"c\":\""+c+"\"}");
  }

string Positions()
  {
   string s="";
   if(!EnregistrerManuels || !TerminalInfoInteger(TERMINAL_CONNECTED))
      return(s);
   int n=0;
   for(int i=0; i<PositionsTotal() && n<10; i++)
     {
      string nom=PositionGetSymbol(i);
      ulong p=(ulong)PositionGetInteger(POSITION_IDENTIFIER);
      // Magique 0 : ouvert a la main. Les ordres du journal et des autres programmes ne passent pas ici
      if(nom=="" || PositionGetInteger(POSITION_MAGIC)!=0 || DejaVu(p))
         continue;
      if(s!="")
         s+=",";
      s+=UnePosition(p,nom,PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY,PositionGetDouble(POSITION_VOLUME),PositionGetDouble(POSITION_PRICE_OPEN),PositionGetDouble(POSITION_SL),PositionGetDouble(POSITION_TP),(datetime)PositionGetInteger(POSITION_TIME),false);
      n++;
     }
   if(TimeLocal()-recentesVues>=60)
     {
      recentesVues=TimeLocal();
      recentes=Recentes();
     }
   return(s+(s!="" && recentes!="" ? "," : "")+recentes);
  }

// Trades ouverts et deja refermes pendant que MT5 etait eteint ou entre deux echanges : trois derniers jours
string Recentes()
  {
   string s="";
   ulong l[];
   datetime t=TimeTradeServer();
   if(!HistorySelect(t-3*86400,t+86400))
      return(s);
   for(int j=0; j<HistoryDealsTotal(); j++)
     {
      ulong d=HistoryDealGetTicket(j);
      long type=HistoryDealGetInteger(d,DEAL_TYPE);
      ulong p=(ulong)HistoryDealGetInteger(d,DEAL_POSITION_ID);
      if(HistoryDealGetInteger(d,DEAL_ENTRY)!=DEAL_ENTRY_IN || HistoryDealGetInteger(d,DEAL_MAGIC)!=0 || (type!=DEAL_TYPE_BUY && type!=DEAL_TYPE_SELL) || p==0 || DejaVu(p))
         continue;
      int n=ArraySize(l);
      if(n>0 && l[n-1]==p)
         continue;
      ArrayResize(l,n+1);
      l[n]=p;
     }
   int faits=0;
   for(int k=0; k<ArraySize(l) && faits<10; k++)
     {
      if(PositionSelectByTicket(l[k]) || !HistorySelectByPosition(l[k]))
         continue;
      double entre=0;
      double sorti=0;
      ulong e=0;
      for(int j=0; j<HistoryDealsTotal(); j++)
        {
         ulong d=HistoryDealGetTicket(j);
         if(HistoryDealGetInteger(d,DEAL_ENTRY)==DEAL_ENTRY_IN)
           {
            entre+=HistoryDealGetDouble(d,DEAL_VOLUME);
            if(e==0)
               e=d;
           }
         else
            sorti+=HistoryDealGetDouble(d,DEAL_VOLUME);
        }
      if(e==0 || sorti<entre-0.000001)
         continue;
      if(s!="")
         s+=",";
      s+=UnePosition(l[k],HistoryDealGetString(e,DEAL_SYMBOL),HistoryDealGetInteger(e,DEAL_TYPE)==DEAL_TYPE_BUY,entre,HistoryDealGetDouble(e,DEAL_PRICE),HistoryDealGetDouble(e,DEAL_SL),HistoryDealGetDouble(e,DEAL_TP),(datetime)HistoryDealGetInteger(e,DEAL_TIME),true);
      faits++;
     }
   return(s);
  }

// Photo d'entree. Symbole du plan en M30 : comme le Rejeu, arretee a la derniere bougie cloturee avant l'entree.
// Autre graphique : seulement si le trade vient de s'ouvrir, sinon la photo montrerait la suite
void PreparerPosition(string ticket,string symbole,string unite,datetime heure)
  {
   if(photoId!="" || posTicket!="")
      return;
   int i=-1;
   for(int j=0; j<ArraySize(noms); j++)
      if(noms[j]==symbole)
         i=j;
   if(i>=0 && unite=="M30")
     {
      posTicket=ticket;
      posI=i;
      posHeure=heure+Decalage();
      rejeuAttente=0;
      return;
     }
   if(TimeGMT()-heure>600)
     {
      photoId="T"+ticket;
      EnvoyerErreur("TROP TARD");
      return;
     }
   PreparerPhoto("T"+ticket,symbole,unite,true);
  }

void ContinuerPosition()
  {
   if(photoId!="")
      return;
   char image[];
   int k=iBarShift(noms[posI],PERIOD_M30,posHeure,false);
   int etat=k<0 ? -1 : PhotoPassee(posI,k+1,image);
   if(etat==0)
      return;
   photoId="T"+posTicket;
   posTicket="";
   rejeuAttente=0;
   if(etat>0)
      Transmettre("image/png",image);
   else
      EnvoyerErreur("Photo impossible");
   if(rejeuId=="")
     {
      if(rejeuGraphique>0)
         ChartClose(rejeuGraphique);
      rejeuGraphique=0;
      rejeuGraphiqueI=-1;
     }
  }

// Demande au site les photos qu'il a deja : apres une pause ou un redemarrage, seules les autres partent
void DemanderDeja()
  {
   int fin=(int)MathMin(ArraySize(rejoues),rejeuListe+500);
   string liste="";
   for(int a=rejeuListe; a<fin; a++)
      liste+=noms[rejoues[a].i]+"|"+(rejoues[a].achat ? "achat" : "vente")+"|"+IntegerToString((long)rejoues[a].entree-DecalagePasse(rejoues[a].entree))+"|"+rejoues[a].criteres+"\n";
   char envoi[];
   char recu[];
   string entetes;
   int taille=StringToCharArray(liste,envoi,0,WHOLE_ARRAY,CP_UTF8);
   if(taille>0)
      ArrayResize(envoi,taille-1);
   int code=WebRequest("POST",AdresseSite+"/api/mt5/rejoue/liste","Content-Type: text/plain\r\nAuthorization: Bearer "+CodeLiaison+"\r\nX-Rejeu: "+rejeuId+"\r\n",15000,envoi,recu,entetes);
   string r=CharArrayToString(recu,0,WHOLE_ARRAY,CP_UTF8);
   if(code==410)
     {
      FinirRejeu();
      return;
     }
   if(code!=200 || StringLen(r)<fin-rejeuListe)
     {
      Patienter(code);
      return;
     }
   for(int a=rejeuListe; a<fin; a++)
      rejoues[a].deja=(StringSubstr(r,a-rejeuListe,1)=="1");
   rejeuListe=fin;
   rejeuPannes=0;
  }

// Site ou Internet en panne : de nouveaux essais toutes les deux minutes pendant une heure
void Patienter(int code)
  {
   Print("Journal, rejeu : le site repond ",IntegerToString(code));
   rejeuPannes++;
   rejeuAttente=0;
   rejeuReprise=TimeGMT()+120;
   if(rejeuPannes>30)
     {
      rejeuMessage="Le site ne recoit plus les photos";
      rejeuEtape=3;
     }
  }

// Une vraie photo de MT5 par passage. Elle part d'une bougie passee et s'arrete a la cassure.
void EnvoyerRejoue()
  {
   if(TimeGMT()<rejeuReprise)
      return;
   if(rejeuListe<ArraySize(rejoues))
     {
      DemanderDeja();
      return;
     }
   while(rejeuFait<ArraySize(rejoues) && rejoues[rejeuFait].deja)
      rejeuFait++;
   if(rejeuFait>=ArraySize(rejoues))
     {
      rejeuEtape=3;
      return;
     }
   Rejoue y=rejoues[rejeuFait];
   if(!OuvrirGraphique(y.i))
     {
      rejeuMessage="MT5 n'a pas pu ouvrir le graphique";
      rejeuEtape=3;
      return;
     }
   char image[];
   int voulu=iBarShift(noms[y.i],PERIOD_M30,y.bougie,false);
   int etat=EstCassure(y,voulu) ? PhotoPassee(y.i,voulu,image) : -1;
   if(etat==0)
      return;
   if(etat<0)
     {
      rejeuRates++;
      rejeuFait++;
      rejeuAttente=0;
      return;
     }
   int d=(int)SymbolInfoInteger(noms[y.i],SYMBOL_DIGITS);
   string trade=noms[y.i]+"|"+(y.achat ? "achat" : "vente")+"|"+IntegerToString((long)y.entree-DecalagePasse(y.entree))+"|"+IntegerToString((long)y.sortie-DecalagePasse(y.sortie))+"|"+DoubleToString(y.prix,d)+"|"+DoubleToString(y.stop,d)+"|"+DoubleToString(y.objectif,d)+"|"+DoubleToString(y.fin,d)+"|"+DoubleToString(y.gain,3)+"|"+y.mesures;
   // Perte d'un lot entier au stop et tailles permises : le site calcule le vrai lot et le vrai montant
   double perte=0;
   if(!OrderCalcProfit((y.achat ? ORDER_TYPE_BUY : ORDER_TYPE_SELL),noms[y.i],1.0,y.prix,y.stop,perte) || perte>=0)
      perte=0;
   trade+="|"+DoubleToString(-perte,2)+"|"+DoubleToString(SymbolInfoDouble(noms[y.i],SYMBOL_VOLUME_STEP),4)+"|"+DoubleToString(SymbolInfoDouble(noms[y.i],SYMBOL_VOLUME_MIN),4)+"|"+DoubleToString(SymbolInfoDouble(noms[y.i],SYMBOL_VOLUME_MAX),2);
   if(y.criteres!="")
      trade+="|"+y.criteres;
   char recu[];
   string entetes;
   int code=WebRequest("POST",AdresseSite+"/api/mt5/rejoue","Content-Type: image/png\r\nAuthorization: Bearer "+CodeLiaison+"\r\nX-Rejeu: "+rejeuId+"\r\nX-Trade: "+trade+"\r\n",15000,image,recu,entetes);
   if(code==410)
     {
      FinirRejeu();
      return;
     }
   if(code==429)
     {
      // Limite du jour : nouvel essai a minuit GMT, ou toutes les 30 minutes si l'horloge du Mac est decalee
      datetime t=TimeGMT();
      rejeuDemain=true;
      rejeuReprise=(datetime)MathMin((double)(t-t%86400+86460),(double)(t+1800));
      rejeuAttente=0;
      ChartClose(rejeuGraphique);
      rejeuGraphique=0;
      rejeuGraphiqueI=-1;
      return;
     }
   if(code!=200)
     {
      Patienter(code);
      return;
     }
   rejeuPannes=0;
   rejeuDemain=false;
   rejeuFait++;
   rejeuAttente=0;
  }

string EtatRejeu()
  {
   if(rejeuId=="")
      return("");
   string f="";
   for(int i=0; i<9; i++)
      f+=(i>0 ? "," : "")+IntegerToString(rejeuFiltres[i]);
   string o="";
   for(int i=0; i<3; i++)
     {
      if(i>0)
         o+=",";
      o+="["+IntegerToString(rejeuObjN[i])+","+IntegerToString(rejeuObjG[i])+","+DoubleToString(rejeuObjR[i],2)+"]";
     }
   string v="";
   for(int i=0; i<ArraySize(rejeuDevN); i++)
      v+=(i>0 ? ",[\"" : "[\"")+Propre(noms[i])+"\","+IntegerToString(rejeuDevN[i])+","+IntegerToString(rejeuDevG[i])+","+DoubleToString(rejeuDevR[i],2)+","+IntegerToString(rejeuDevD[i])+"]";
   string w="";
   for(int i=0; i<ANNEES; i++)
      if(rejeuAnN[i]>0)
         w+=(w!="" ? ",[" : "[")+IntegerToString(2000+i)+","+IntegerToString(rejeuAnN[i])+","+IntegerToString(rejeuAnG[i])+","+DoubleToString(rejeuAnR[i],2)+"]";
   return(",\"rejeu\":{\"id\":\""+rejeuId+"\",\"e\":"+IntegerToString(rejeuEtape)+",\"k\":"+IntegerToString(rejeuK)+",\"fait\":"+IntegerToString(rejeuFait)+",\"total\":"+IntegerToString(ArraySize(rejoues))+",\"rates\":"+IntegerToString(rejeuRates)+",\"j\":"+(rejeuDemain ? "true" : "false")+",\"b\":["+IntegerToString(rejeuLues)+","+IntegerToString(rejeuMois*22*48+BougiesComparees+20)+","+IntegerToString(rejeuCalcul)+"],\"w\":\""+Propre(rejeuIgnores)+"\",\"m\":\""+Propre(rejeuMessage)+"\",\"f\":["+f+"],\"o\":["+o+"],\"d\":["+v+"],\"a\":["+w+"],\"p\":["+IntegerToString(rejeuPire)+","+DoubleToString(rejeuCreux,2)+"]}");
  }

//+------------------------------------------------------------------+
//| Photo du graphique, demandee par l'application                   |
//+------------------------------------------------------------------+
bool LirePeriode(string t,ENUM_TIMEFRAMES &p)
  {
   if(t=="M1")
      p=PERIOD_M1;
   else if(t=="M3")
      p=PERIOD_M3;
   else if(t=="M5")
      p=PERIOD_M5;
   else if(t=="M15")
      p=PERIOD_M15;
   else if(t=="M30")
      p=PERIOD_M30;
   else if(t=="H1")
      p=PERIOD_H1;
   else if(t=="H2")
      p=PERIOD_H2;
   else if(t=="H4")
      p=PERIOD_H4;
   else if(t=="D1")
      p=PERIOD_D1;
   else if(t=="W1")
      p=PERIOD_W1;
   else
      return(false);
   return(true);
  }

void PreparerPhoto(string id,string symbole,string unite,bool libre)
  {
   FinirPhoto();
   photoId=id;
   photoSymbole=symbole;
   bool connu=libre;
   for(int j=0; j<ArraySize(noms); j++)
      if(noms[j]==symbole)
         connu=true;
   if(!connu || !LirePeriode(unite,photoPeriode))
     {
      EnvoyerErreur("Symbole ou unite de temps inconnu");
      return;
     }
   // Un graphique deja ouvert, avec vos indicateurs et vos traces, passe en premier
   long g=ChartFirst();
   while(g>=0)
     {
      if(ChartSymbol(g)==photoSymbole && ChartPeriod(g)==photoPeriode)
        {
         Photographier(g);
         return;
        }
      g=ChartNext(g);
     }
   // Sinon un graphique est ouvert le temps de la photo, avec les bandes et le RSI du plan
   photoGraphique=ChartOpen(photoSymbole,photoPeriode);
   if(photoGraphique<=0)
     {
      EnvoyerErreur("MT5 n'a pas pu ouvrir le graphique");
      return;
     }
   ChartSetInteger(photoGraphique,CHART_MODE,CHART_CANDLES);
   ChartSetInteger(photoGraphique,CHART_AUTOSCROLL,true);
   ChartSetInteger(photoGraphique,CHART_SHIFT,true);
   ChartSetInteger(photoGraphique,CHART_SHOW_GRID,false);
   ChartSetInteger(photoGraphique,CHART_SCALE,3);
   photoBandes=iBands(photoSymbole,photoPeriode,PeriodeBandes,0,EcartBandes,PRICE_CLOSE);
   photoRsi=iRSI(photoSymbole,photoPeriode,PeriodeRSI,PRICE_CLOSE);
   ChartIndicatorAdd(photoGraphique,0,photoBandes);
   ChartIndicatorAdd(photoGraphique,1,photoRsi);
   ChartRedraw(photoGraphique);
   photoAttente=0;
  }

// Laisse au graphique le temps de charger ses bougies, 15 secondes au plus
void ContinuerPhoto()
  {
   photoAttente++;
   bool pret=(BarsCalculated(photoBandes)>PeriodeBandes && BarsCalculated(photoRsi)>PeriodeRSI);
   if(!pret && photoAttente<5)
      return;
   if(!pret)
      EnvoyerErreur("MT5 n'a pas fini de charger ce graphique. Reessayez");
   else
      Photographier(photoGraphique);
  }

void Photographier(long g)
  {
   char image[];
   Comment(""); // le texte du programme ne doit pas etre sur la photo
   if(!PrendreImage(g,FICHIER_PHOTO,1280,720,ALIGN_RIGHT,image))
      EnvoyerErreur("MT5 n'a pas pu photographier le graphique");
   else
      Transmettre("image/png",image);
  }

// ALIGN_RIGHT : toujours les prix les plus recents. ALIGN_LEFT : a partir de la premiere bougie visible.
bool PrendreImage(long g,string fichier,int largeur,int hauteur,ENUM_ALIGN_MODE cote,char &image[])
  {
   CacherLignes(g);
   ChartRedraw(g);
   Sleep(300);
   FileDelete(fichier);
   bool ok=ChartScreenShot(g,fichier,largeur,hauteur,cote);
   int taille=0;
   for(int i=0; ok && i<15 && taille<1000; i++)
     {
      Sleep(200);
      int f=FileOpen(fichier,FILE_READ|FILE_BIN);
      if(f==INVALID_HANDLE)
         continue;
      taille=(int)FileReadArray(f,image);
      FileClose(f);
     }
   RemettreLignes(g);
   FileDelete(fichier);
   return(taille>=1000);
  }

void EnvoyerErreur(string texte)
  {
   char envoi[];
   int n=StringToCharArray(texte,envoi,0,WHOLE_ARRAY,CP_UTF8);
   ArrayResize(envoi,n-1);
   Print("Journal, photo : ",texte);
   Transmettre("text/plain",envoi);
  }

void Transmettre(string type,char &envoi[])
  {
   char recu[];
   string entetes;
   // T suivi du numero : photo d'entree d'une position ; sinon, photo demandee par l'application
   bool position=(StringSubstr(photoId,0,1)=="T");
   int code=WebRequest("POST",AdresseSite+(position ? "/api/mt5/position" : "/api/mt5/image"),"Content-Type: "+type+"\r\nAuthorization: Bearer "+CodeLiaison+"\r\n"+(position ? "X-Position: "+StringSubstr(photoId,1,-1) : "X-Photo: "+photoId)+"\r\n",15000,envoi,recu,entetes);
   if(code!=200)
      Print("Journal, photo : le site repond ",IntegerToString(code));
   FinirPhoto();
  }

void FinirPhoto()
  {
   photoId="";
   if(photoGraphique>0)
      ChartClose(photoGraphique);
   if(photoBandes!=INVALID_HANDLE)
      IndicatorRelease(photoBandes);
   if(photoRsi!=INVALID_HANDLE)
      IndicatorRelease(photoRsi);
   photoGraphique=0;
   photoBandes=INVALID_HANDLE;
   photoRsi=INVALID_HANDLE;
  }


void Rendre(string id,bool ok,string texte,double lots,double prix,double stop,double objectif,int d,ulong position,double risque=0)
  {
   if(resultats!="")
      resultats+=",";
   resultats+="{\"id\":\""+Propre(id)+"\",\"ok\":"+(ok ? "true" : "false")+",\"m\":\""+Propre(texte)+"\",\"lots\":"+DoubleToString(lots,2)+",\"prix\":"+DoubleToString(prix,d)+",\"stop\":"+DoubleToString(stop,d)+",\"objectif\":"+DoubleToString(objectif,d)+",\"ticket\":\""+IntegerToString((long)position)+"\",\"risque\":"+DoubleToString(risque,2)+"}";
   Print("Journal : ",texte);
  }

void Refuser(string id,string texte)
  {
   Rendre(id,false,texte,0,0,0,0,2,0);
  }

//+------------------------------------------------------------------+
//| Execution                                                        |
//+------------------------------------------------------------------+
void Executer(string id,string symbole,bool achat,double stop)
  {
   int i=-1;
   for(int j=0; j<ArraySize(noms); j++)
      if(noms[j]==symbole)
         i=j;
   string raison=Blocage();
   if(i<0)
      raison="Symbole inconnu";
   if(raison!="")
     {
      Refuser(id,raison);
      return;
     }
   // Le plan est verifie une nouvelle fois, au moment de l'ordre
   if(Verifier(i,achat)!=ToutBon())
     {
      Refuser(id,"Le plan n'est plus respecte");
      return;
     }
   int d=(int)SymbolInfoInteger(symbole,SYMBOL_DIGITS);
   double point=SymbolInfoDouble(symbole,SYMBOL_POINT);
   MqlTick k;
   if(!SymbolInfoTick(symbole,k))
     {
      Refuser(id,"Prix indisponible");
      return;
     }
   double prix=achat ? k.ask : k.bid;
   stop=NormalizeDouble(stop,d);
   double distance=achat ? prix-stop : stop-prix;
   double minimum=(double)SymbolInfoInteger(symbole,SYMBOL_TRADE_STOPS_LEVEL)*point+(k.ask-k.bid);
   if(stop<=0 || distance<=minimum)
     {
      Refuser(id,"Stop du mauvais cote ou trop proche du prix");
      return;
     }
   double pas=SymbolInfoDouble(symbole,SYMBOL_TRADE_TICK_SIZE);
   double objectif=achat ? prix+distance*GainMinimum : prix-distance*GainMinimum;
   if(pas>0)
      objectif=(achat ? MathCeil(objectif/pas-0.000001) : MathFloor(objectif/pas+0.000001))*pas;
   objectif=NormalizeDouble(objectif,d);
   // Taille : la perte au stop ne depasse pas le risque choisi
   ENUM_ORDER_TYPE type=achat ? ORDER_TYPE_BUY : ORDER_TYPE_SELL;
   double perte=0;
   if(!OrderCalcProfit(type,symbole,1.0,prix,stop,perte) || perte>=0)
     {
      Refuser(id,"Calcul du risque impossible");
      return;
     }
   double capital=MathMin(AccountInfoDouble(ACCOUNT_BALANCE),AccountInfoDouble(ACCOUNT_EQUITY));
   double pasLot=SymbolInfoDouble(symbole,SYMBOL_VOLUME_STEP);
   double minLot=SymbolInfoDouble(symbole,SYMBOL_VOLUME_MIN);
   double maxLot=SymbolInfoDouble(symbole,SYMBOL_VOLUME_MAX);
   if(pasLot<=0)
     {
      Refuser(id,"Taille de lot inconnue");
      return;
     }
   double lots=MathFloor(capital*RisquePourcent/100.0/(-perte)/pasLot+0.000001)*pasLot;
   lots=NormalizeDouble(MathMin(lots,maxLot),2);
   if(lots<minLot)
     {
      Refuser(id,"Le plus petit lot depasse deja votre risque avec ce stop");
      return;
     }
   double marge=0;
   if(!OrderCalcMargin(type,symbole,lots,prix,marge) || marge>AccountInfoDouble(ACCOUNT_MARGIN_FREE))
     {
      Refuser(id,"Marge insuffisante");
      return;
     }
   trade.SetTypeFillingBySymbol(symbole);
   bool ok=trade.PositionOpen(symbole,type,lots,prix,stop,objectif,"Journal de trading");
   uint code=trade.ResultRetcode();
   if(ok && (code==TRADE_RETCODE_DONE || code==TRADE_RETCODE_DONE_PARTIAL || code==TRADE_RETCODE_PLACED))
     {
      ulong position=trade.ResultOrder();
      if(HistoryDealSelect(trade.ResultDeal()))
         position=(ulong)HistoryDealGetInteger(trade.ResultDeal(),DEAL_POSITION_ID);
      Rendre(id,true,"Trade ouvert",trade.ResultVolume(),trade.ResultPrice()>0 ? trade.ResultPrice() : prix,stop,objectif,d,position,-perte*trade.ResultVolume());
     }
   else
      if(code==TRADE_RETCODE_TIMEOUT || code==TRADE_RETCODE_CONNECTION)
         Refuser(id,"Reponse du courtier incertaine : verifiez vos positions dans MT5");
      else
         Refuser(id,"Le courtier a refuse : "+trade.ResultRetcodeDescription());
  }

//+------------------------------------------------------------------+
//| Gardien : trades passes a la main, hors de l'application         |
//+------------------------------------------------------------------+
void OnTradeTransaction(const MqlTradeTransaction &trans,const MqlTradeRequest &request,const MqlTradeResult &result)
  {
   if(trans.type==TRADE_TRANSACTION_DEAL_ADD)
     {
      recentesVues=0;
      dernierEchange=0;
     }
   if(!GardienActif || trans.type!=TRADE_TRANSACTION_DEAL_ADD || !HistoryDealSelect(trans.deal))
      return;
   if(HistoryDealGetInteger(trans.deal,DEAL_ENTRY)!=DEAL_ENTRY_IN || HistoryDealGetInteger(trans.deal,DEAL_MAGIC)==MAGIQUE)
      return;
   // Seulement les trades manuels (ordinateur, telephone, web) qui viennent de s'ouvrir
   long origine=HistoryDealGetInteger(trans.deal,DEAL_REASON);
   if(origine!=DEAL_REASON_CLIENT && origine!=DEAL_REASON_MOBILE && origine!=DEAL_REASON_WEB)
      return;
   if(TimeTradeServer()-(datetime)HistoryDealGetInteger(trans.deal,DEAL_TIME)>60)
      return;
   int n=ArraySize(aControler);
   ArrayResize(aControler,n+1);
   aControler[n]=(ulong)HistoryDealGetInteger(trans.deal,DEAL_POSITION_ID);
   Garder();
  }

void Garder()
  {
   int n=ArraySize(aControler);
   if(n==0)
      return;
   for(int j=0; j<n; j++)
      Controler(aControler[j]);
   ArrayResize(aControler,0);
  }

void Controler(ulong ticket)
  {
   if(!PositionSelectByTicket(ticket) || (CompteReel() && !AutoriserCompteReel))
      return;
   if(AccountInfoInteger(ACCOUNT_MARGIN_MODE)!=ACCOUNT_MARGIN_MODE_RETAIL_HEDGING)
     {
      Alert("Journal : le gardien demande un compte de type hedging. Trade non controle.");
      return;
     }
   string s=PositionGetString(POSITION_SYMBOL);
   bool achat=(PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY);
   string raison="symbole hors du plan";
   for(int i=0; i<ArraySize(noms); i++)
      if(noms[i]==s)
        {
         // Pour les limites, le trade lui-meme ne compte pas
         raison=(StringSubstr(Verifier(i,achat),0,REGLES-1)==StringSubstr(ToutBon(),0,REGLES-1) && PlaceLibre(s,ticket) && Pause()=="") ? "" : "plan non respecte";
        }
   if(!PositionSelectByTicket(ticket))
      return;
   if(raison=="" && PositionGetDouble(POSITION_SL)<=0)
      raison="pas de stop";
   if(raison=="")
      return;
   if(trade.PositionClose(ticket))
      Alert("Journal : trade "+s+" ferme par le gardien ("+raison+").");
   else
      Alert("Journal : le gardien n'a pas pu fermer "+s+" ("+raison+"). Verifiez vos positions.");
  }

void Afficher()
  {
   string b=Blocage();
   Comment("Journal de trading\n"+message+"\n"+(CompteReel() ? "COMPTE REEL" : "Compte demo")+", risque "+DoubleToString(RisquePourcent,2)+" % par trade\n"+(b=="" ? "Ordres autorises" : "Ordres bloques : "+b)+(Pause()=="" ? "" : "\nPAUSE : "+Pause())+"\nGardien : "+(GardienActif ? "actif" : "inactif"));
  }
//+------------------------------------------------------------------+
