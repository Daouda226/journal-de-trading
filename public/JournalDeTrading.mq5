//+------------------------------------------------------------------+
//| Journal de trading : passe les ordres demandes dans              |
//| l'application, seulement si le plan de trading est respecte.     |
//| Il ne choisit jamais un trade tout seul.                         |
//+------------------------------------------------------------------+
#property copyright "Journal de trading"
#property version   "1.80"
#include <Trade\Trade.mqh>

input string AdresseSite="https://journal-de-trading.bilyboyouedraogo1.workers.dev"; // Adresse du site
input string CodeLiaison="";              // Code de liaison (application, Reglages)
input string Symboles="EURUSD,GBPUSD,USDCHF,GOLD"; // Symboles, comme dans MT5
input double RisquePourcent=0;            // Risque par trade en % (obligatoire, 2 au plus)
input double GainMinimum=1.0;             // Objectif : nombre de fois le risque (1 au moins)
input bool   AutoriserCompteReel=false;   // Autoriser le compte reel
input bool   GardienActif=false;          // Gardien : fermer les trades manuels hors plan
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
string photoId="";          // photo du graphique demandee par l'application
string photoSymbole="";
ENUM_TIMEFRAMES photoPeriode=PERIOD_M30;
long photoGraphique=0;      // graphique ouvert expres, a refermer
int photoBandes=INVALID_HANDLE;
int photoRsi=INVALID_HANDLE;
int photoAttente=0;

// Rejeu du passe : les signaux du plan retrouves dans l'historique des prix
#define REJEU_MAX 300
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
string rejeuMessage="";
int rejeuFiltres[9];
// Les memes signaux avec un objectif de 1, 1.5 et 2 fois le risque
int rejeuObjN[3];
int rejeuObjG[3];
double rejeuObjR[3];

//+------------------------------------------------------------------+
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
      hBandesH4[i]=iBands(noms[i],PERIOD_H4,PeriodeBandes,0,EcartBandes,PRICE_CLOSE);
      hRsiH4[i]=iRSI(noms[i],PERIOD_H4,PeriodeRSI,PRICE_CLOSE);
      hBandesM30[i]=iBands(noms[i],PERIOD_M30,PeriodeBandes,0,EcartBandes,PRICE_CLOSE);
      hRsiM30[i]=iRSI(noms[i],PERIOD_M30,PeriodeRSI,PRICE_CLOSE);
      hAtr[i]=iATR(noms[i],PERIOD_M30,PeriodeATR);
      hAtrH4[i]=iATR(noms[i],PERIOD_H4,PeriodeATR);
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
   if(rejeuId!="")
      ContinuerRejeu();
   // Hors des horaires du plan, un echange toutes les 6 secondes suffit
   if(!DansHoraires() && rejeuId=="" && resultats=="" && TimeLocal()-dernierEchange<6)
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
      s+="{\"s\":\""+Propre(noms[i])+"\",\"d\":"+IntegerToString(d)+",\"bid\":"+DoubleToString(k.bid,d)+",\"ask\":"+DoubleToString(k.ask,d)+",\"a\":\""+Verifier(i,true)+"\",\"v\":\""+Verifier(i,false)+"\",\"sa\":"+DoubleToString(StopPlan(i,true),d)+",\"sv\":"+DoubleToString(StopPlan(i,false),d)+"}";
     }
   string debut="{\"v\":7,\"c\":\""+Courtier()+"\",\"fermetures\":["+Fermetures()+"],\"reel\":";
   return(debut+(CompteReel() ? "true" : "false")+",\"blocage\":\""+Propre(Blocage())+"\",\"monnaie\":\""+Propre(AccountInfoString(ACCOUNT_CURRENCY))+"\",\"solde\":"+DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY),2)+",\"risque\":"+DoubleToString(RisquePourcent,2)+",\"gain\":"+DoubleToString(GainMinimum,2)+",\"pause\":\""+Propre(Pause())+"\",\"pas\":"+(DansHoraires() ? "3" : "20")+",\"symboles\":["+s+"],\"annonces\":"+Annonces()+EtatRejeu()+",\"resultats\":["+resultats+"]}");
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
   // PHOTO|id|symbole|unite de temps
   for(int i=1; i<nb; i++)
      if(StringSplit(lignes[i],'|',champs)==4 && champs[0]=="PHOTO")
         PreparerPhoto(champs[1],champs[2],champs[3]);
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
     }
  }

//+------------------------------------------------------------------+
//| Rejeu du passe                                                   |
//+------------------------------------------------------------------+
void LancerRejeu(string id,int mois)
  {
   FinirRejeu();
   if(mois<1 || mois>36)
      return;
   rejeuId=id;
   rejeuMois=mois;
   rejeuEtape=1;
   Print("Journal, rejeu : ",IntegerToString(mois)," mois");
  }

void FinirRejeu()
  {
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
  }

void ContinuerRejeu()
  {
   if(rejeuEtape==1)
     {
      if(!HistoriquePret(rejeuK) || !Rejouer(rejeuK))
         return;
      rejeuK++;
      rejeuVu=0;
      rejeuAttente=0;
      if(rejeuK<ArraySize(noms))
         return;
      Classer();
      rejeuEtape=(ArraySize(rejoues)>0 ? 2 : 3);
     }
   else if(rejeuEtape==2)
      for(int k=0; k<3 && rejeuEtape==2; k++)
         EnvoyerRejoue();
  }

// MT5 telecharge l'historique peu a peu : on attend qu'il n'avance plus
bool HistoriquePret(int i)
  {
   datetime t[];
   int besoin=rejeuMois*22*48+BougiesComparees+20;
   int n=CopyTime(noms[i],PERIOD_M30,0,besoin,t);
   int h=CopyTime(noms[i],PERIOD_H4,0,rejeuMois*22*6+60,t);
   rejeuAttente++;
   bool complet=(n>=besoin || (n>0 && n==rejeuVu));
   rejeuVu=n;
   bool calcule=(n>0 && h>0 && BarsCalculated(hBandesM30[i])>=n && BarsCalculated(hRsiM30[i])>=n && BarsCalculated(hAtr[i])>=n && BarsCalculated(hBandesH4[i])>=h && BarsCalculated(hRsiH4[i])>=h && BarsCalculated(hAtrH4[i])>=h);
   if(complet && calcule)
      return(true);
   if(rejeuAttente>60)
     {
      rejeuMessage="Historique illisible pour "+noms[i];
      rejeuEtape=3;
     }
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
   int n=CopyRates(s,PERIOD_M30,0,rejeuMois*22*48+BougiesComparees+20,r);
   if(n<BougiesComparees+20 || !Lire(hBandesM30[i],1,n-1,haut) || !Lire(hBandesM30[i],2,n-1,bas))
      return(false);
   double point=SymbolInfoDouble(s,SYMBOL_POINT);
   int avant=ArraySize(rejoues);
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
      y.mesures=Mesures(i,achat,d30,d4,r[x].high-r[x].low,MathAbs(r[x].close-r[x].open));
      int k=ArraySize(rejoues);
      ArrayResize(rejoues,k+1,200);
      rejoues[k]=y;
     }
   if(iTime(s,PERIOD_M30,0)!=r[n-1].time)
     {
      ArrayResize(rejoues,avant);
      return(false);
     }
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
   if(n>REJEU_MAX)
      ArrayResize(rejoues,REJEU_MAX);
  }

// Le programme dessine lui-meme le graphique, a partir des prix : aucune fenetre MT5, donc jamais la mauvaise date
#define DL 1000
#define DH 600
#define DBOUGIES 100
uchar dessin[];             // une couleur par point, de 0 a 7
// Lettres de 5 colonnes sur 7 points, de l'espace au Z
const uchar POLICE[]=
  {
   0,0,0,0,0, 0,0,95,0,0, 0,7,0,7,0, 20,127,20,127,20, 36,42,127,42,18, 35,19,8,100,98, 54,73,86,32,80, 0,8,7,3,0,
   0,28,34,65,0, 0,65,34,28,0, 42,28,127,28,42, 8,8,62,8,8, 0,128,112,48,0, 8,8,8,8,8, 0,0,96,96,0, 32,16,8,4,2,
   62,81,73,69,62, 0,66,127,64,0, 114,73,73,73,70, 33,65,73,77,51, 24,20,18,127,16, 39,69,69,69,57, 60,74,73,73,49, 65,33,17,9,7,
   54,73,73,73,54, 70,73,73,41,30, 0,0,20,0,0, 0,64,52,0,0, 0,8,20,34,65, 20,20,20,20,20, 0,65,34,20,8, 2,1,89,9,6,
   62,65,93,89,78, 124,18,17,18,124, 127,73,73,73,54, 62,65,65,65,34, 127,65,65,65,62, 127,73,73,73,65, 127,9,9,9,1, 62,65,65,81,115,
   127,8,8,8,127, 0,65,127,65,0, 32,64,65,63,1, 127,8,20,34,65, 127,64,64,64,64, 127,2,28,2,127, 127,4,8,16,127, 62,65,65,65,62,
   127,9,9,9,6, 62,65,81,33,94, 127,9,25,41,70, 38,73,73,73,50, 3,1,127,1,3, 63,64,64,64,63, 31,32,64,32,31, 63,64,56,64,63,
   99,20,8,20,99, 3,4,120,4,3, 97,89,73,77,67
  };

void PosePoint(int x,int y,int couleur)
  {
   if(x>=0 && x<DL && y>=0 && y<DH)
      dessin[y*DL+x]=(uchar)couleur;
  }

void Bloc(int x1,int y1,int x2,int y2,int couleur)
  {
   for(int y=(int)MathMin(y1,y2); y<=(int)MathMax(y1,y2); y++)
      for(int x=(int)MathMin(x1,x2); x<=(int)MathMax(x1,x2); x++)
         PosePoint(x,y,couleur);
  }

void Trait(int x1,int y1,int x2,int y2,int couleur,int epais)
  {
   int n=(int)MathMax(MathAbs(x2-x1),MathAbs(y2-y1));
   for(int k=0; k<=n; k++)
     {
      int x=(n==0 ? x1 : (int)MathRound(x1+(double)(x2-x1)*k/n));
      int y=(n==0 ? y1 : (int)MathRound(y1+(double)(y2-y1)*k/n));
      PosePoint(x,y,couleur);
      if(epais>1)
         PosePoint(x,y+1,couleur);
     }
  }

void Ecrire(int x,int y,string texte,int couleur)
  {
   StringToUpper(texte);
   for(int k=0; k<StringLen(texte); k++)
     {
      int c=(int)StringGetCharacter(texte,k)-32;
      if(c>=0 && c<59)
         for(int a=0; a<5; a++)
            for(int b=0; b<7; b++)
               if(((POLICE[c*5+a]>>b)&1)==1)
                  Bloc(x+k*12+a*2,y+b*2,x+k*12+a*2+1,y+b*2+1,couleur);
     }
  }

// Les 100 bougies jusqu'a la cassure comprise, les bandes et le RSI. Faux si la derniere bougie n'est pas la cassure.
bool Dessiner(Rejoue &y,char &image[])
  {
   string s=noms[y.i];
   MqlRates r[];
   double mil[],haut[],bas[],rsi[];
   int v=iBarShift(s,PERIOD_M30,y.bougie,false);
   int n=DBOUGIES;
   if(v<1 || CopyRates(s,PERIOD_M30,v,n,r)!=n || !LireA(hBandesM30[y.i],0,v,n,mil) || !LireA(hBandesM30[y.i],1,v,n,haut) || !LireA(hBandesM30[y.i],2,v,n,bas) || !LireA(hRsiM30[y.i],0,v,n,rsi))
      return(false);
   if(r[n-1].time!=y.bougie || (y.achat ? r[n-1].close<=haut[n-1] || r[n-2].close>haut[n-2] : r[n-1].close>=bas[n-1] || r[n-2].close<bas[n-2]))
      return(false);
   ArrayResize(dessin,DL*DH);
   for(int k=0; k<DL*DH; k++)
      dessin[k]=0;
   double pmax=haut[0];
   double pmin=bas[0];
   for(int k=0; k<n; k++)
     {
      pmax=MathMax(pmax,MathMax(r[k].high,haut[k]));
      pmin=MathMin(pmin,MathMin(r[k].low,bas[k]));
     }
   double ecart=pmax-pmin;
   if(ecart<=0)
      return(false);
   pmax+=ecart*0.08;
   pmin-=ecart*0.08;
   ecart=pmax-pmin;
   // Zones : prix de 30 a 420, RSI de 440 a 560
   int fin=n*8+40;
   int chiffres=(int)SymbolInfoInteger(s,SYMBOL_DIGITS);
   for(int k=1; k<6; k++)
     {
      int h=30+k*65;
      Trait(0,h,fin,h,1,1);
      Ecrire(fin+12,h-7,DoubleToString(pmax-ecart*(h-30)/390,chiffres),2);
     }
   for(int k=11; k<n; k+=24)
     {
      Trait(k*8+4,30,k*8+4,560,1,1);
      string t=TimeToString((datetime)(r[k].time-DecalagePasse(r[k].time)),TIME_DATE|TIME_MINUTES);
      Ecrire((int)MathMax(0,k*8+4-66),572,StringSubstr(t,8,2)+"/"+StringSubstr(t,5,2)+" "+StringSubstr(t,11,5),2);
     }
   for(int k=30; k<=70; k+=20)
     {
      int h=560-(int)MathRound(k*1.2);
      Trait(0,h,fin,h,(k==50 ? 2 : 1),1);
      Ecrire(fin+12,h-7,IntegerToString(k),2);
     }
   for(int k=0; k<n; k++)
     {
      int x=k*8+4;
      int c=(r[k].close>=r[k].open ? 3 : 4);
      Trait(x,HauteurPrix(r[k].high,pmax,ecart),x,HauteurPrix(r[k].low,pmax,ecart),c,1);
      Bloc(x-2,HauteurPrix(r[k].open,pmax,ecart),x+2,HauteurPrix(r[k].close,pmax,ecart),c);
      if(k==0)
         continue;
      Trait(x-8,HauteurPrix(haut[k-1],pmax,ecart),x,HauteurPrix(haut[k],pmax,ecart),5,2);
      Trait(x-8,HauteurPrix(mil[k-1],pmax,ecart),x,HauteurPrix(mil[k],pmax,ecart),6,1);
      Trait(x-8,HauteurPrix(bas[k-1],pmax,ecart),x,HauteurPrix(bas[k],pmax,ecart),5,2);
      Trait(x-8,560-(int)MathRound(rsi[k-1]*1.2),x,560-(int)MathRound(rsi[k]*1.2),5,2);
     }
   Trait(0,430,DL,430,2,1);
   Trait(fin,30,fin,560,2,1);
   Trait(0,560,DL,560,2,1);
   // La cassure, reperee sous la bougie pour un achat et au-dessus pour une vente
   int bx=(n-1)*8+4;
   int by=(y.achat ? HauteurPrix(r[n-1].low,pmax,ecart)+8 : HauteurPrix(r[n-1].high,pmax,ecart)-8);
   int sens=(y.achat ? 1 : -1);
   for(int k=0; k<10; k++)
      Trait(bx-k,by+sens*k,bx+k,by+sens*k,7,1);
   Ecrire(bx-90,(y.achat ? (int)MathMin(by+14,410) : (int)MathMax(by-28,34)),"CASSURE",7);
   Ecrire(6,8,s+" M30 - HEURE GMT",2);
   Ecrire(6,440,"RSI "+IntegerToString(PeriodeRSI)+" : "+DoubleToString(rsi[n-1],1),2);
   return(FairePng(image));
  }

int HauteurPrix(double p,double pmax,double ecart)
  {
   return(30+(int)MathRound((pmax-p)/ecart*390));
  }

// ---- Fichier PNG de 16 couleurs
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

bool FairePng(char &image[])
  {
   uchar brut[];
   uchar cle[];
   uchar zip[];
   uchar png[];
   uchar m[];
   int ligne=DL/2+1;
   ArrayResize(brut,DH*ligne);
   uint s1=1;
   uint s2=0;
   for(int y=0; y<DH; y++)
     {
      brut[y*ligne]=0;
      for(int x=0; x<DL/2; x++)
         brut[y*ligne+1+x]=(uchar)(dessin[y*DL+x*2]*16+dessin[y*DL+x*2+1]);
     }
   for(int k=0; k<DH*ligne; k++)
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
   AjouterNombre(m,nm,DL);
   AjouterNombre(m,nm,DH);
   ArrayResize(m,13);
   m[8]=4;
   m[9]=3;
   m[10]=0;
   m[11]=0;
   m[12]=0;
   Morceau(png,n,"IHDR",m,13);
   // fond, grille, texte, hausse, baisse, bandes, milieu, cassure
   uint palette[8]={0xFFFFFF,0xE4E6EA,0x4A4F58,0x0A8F5B,0xD23B3B,0x2743C9,0x9AA6E0,0xD97700};
   ArrayResize(m,24);
   for(int k=0; k<8; k++)
      for(int j=0; j<3; j++)
         m[k*3+j]=(uchar)((palette[k]>>(16-8*j))&255);
   Morceau(png,n,"PLTE",m,24);
   Morceau(png,n,"IDAT",idat,ni);
   Morceau(png,n,"IEND",m,0);
   ArrayResize(image,n);
   for(int k=0; k<n; k++)
      image[k]=(char)png[k];
   return(true);
  }

void EnvoyerRejoue()
  {
   if(rejeuFait>=ArraySize(rejoues))
     {
      rejeuEtape=3;
      return;
     }
   Rejoue y=rejoues[rejeuFait];
   char image[];
   rejeuAttente++;
   if(!Dessiner(y,image))
     {
      rejeuRates++;
      rejeuFait++;
      rejeuAttente=0;
      return;
     }
   int d=(int)SymbolInfoInteger(noms[y.i],SYMBOL_DIGITS);
   string trade=noms[y.i]+"|"+(y.achat ? "achat" : "vente")+"|"+IntegerToString((long)y.entree-DecalagePasse(y.entree))+"|"+IntegerToString((long)y.sortie-DecalagePasse(y.sortie))+"|"+DoubleToString(y.prix,d)+"|"+DoubleToString(y.stop,d)+"|"+DoubleToString(y.objectif,d)+"|"+DoubleToString(y.fin,d)+"|"+DoubleToString(y.gain,3)+"|"+y.mesures;
   char recu[];
   string entetes;
   int code=WebRequest("POST",AdresseSite+"/api/mt5/rejoue","Content-Type: image/png\r\nAuthorization: Bearer "+CodeLiaison+"\r\nX-Rejeu: "+rejeuId+"\r\nX-Trade: "+trade+"\r\n",15000,image,recu,entetes);
   if(code==410)
     {
      FinirRejeu();
      return;
     }
   if(code!=200)
     {
      Print("Journal, rejeu : le site repond ",IntegerToString(code));
      if(rejeuAttente>8)
        {
         rejeuMessage="Le site ne recoit plus les photos";
         rejeuEtape=3;
        }
      return;
     }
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
   return(",\"rejeu\":{\"id\":\""+rejeuId+"\",\"e\":"+IntegerToString(rejeuEtape)+",\"k\":"+IntegerToString(rejeuK)+",\"fait\":"+IntegerToString(rejeuFait)+",\"total\":"+IntegerToString(ArraySize(rejoues))+",\"rates\":"+IntegerToString(rejeuRates)+",\"m\":\""+Propre(rejeuMessage)+"\",\"f\":["+f+"],\"o\":["+o+"]}");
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

void PreparerPhoto(string id,string symbole,string unite)
  {
   FinirPhoto();
   photoId=id;
   photoSymbole=symbole;
   bool connu=false;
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
   if(!PrendreImage(g,1280,720,ALIGN_RIGHT,image))
      EnvoyerErreur("MT5 n'a pas pu photographier le graphique");
   else
      Transmettre("image/png",image);
  }

// ALIGN_RIGHT : toujours les prix les plus recents. ALIGN_LEFT : a partir de la premiere bougie visible.
bool PrendreImage(long g,int largeur,int hauteur,ENUM_ALIGN_MODE cote,char &image[])
  {
   ChartRedraw(g);
   Sleep(300);
   FileDelete(FICHIER_PHOTO);
   bool ok=ChartScreenShot(g,FICHIER_PHOTO,largeur,hauteur,cote);
   int taille=0;
   for(int i=0; ok && i<15 && taille<1000; i++)
     {
      Sleep(200);
      int f=FileOpen(FICHIER_PHOTO,FILE_READ|FILE_BIN);
      if(f==INVALID_HANDLE)
         continue;
      taille=(int)FileReadArray(f,image);
      FileClose(f);
     }
   FileDelete(FICHIER_PHOTO);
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
   int code=WebRequest("POST",AdresseSite+"/api/mt5/image","Content-Type: "+type+"\r\nAuthorization: Bearer "+CodeLiaison+"\r\nX-Photo: "+photoId+"\r\n",15000,envoi,recu,entetes);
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


void Rendre(string id,bool ok,string texte,double lots,double prix,double stop,double objectif,int d,ulong position)
  {
   if(resultats!="")
      resultats+=",";
   resultats+="{\"id\":\""+Propre(id)+"\",\"ok\":"+(ok ? "true" : "false")+",\"m\":\""+Propre(texte)+"\",\"lots\":"+DoubleToString(lots,2)+",\"prix\":"+DoubleToString(prix,d)+",\"stop\":"+DoubleToString(stop,d)+",\"objectif\":"+DoubleToString(objectif,d)+",\"ticket\":\""+IntegerToString((long)position)+"\"}";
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
      Rendre(id,true,"Trade ouvert",trade.ResultVolume(),trade.ResultPrice()>0 ? trade.ResultPrice() : prix,stop,objectif,d,position);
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
