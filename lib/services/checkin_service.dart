import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../config/checkin_rewards_config.dart';
import 'backend_client.dart';
import 'checkin_reminder_service.dart';
import 'xp_service.dart';

// ═══════════════════════════════════════════════════════════════════
// STATUS DE UM DIA NO CALENDÁRIO
// ═══════════════════════════════════════════════════════════════════
enum CheckinDayStatus {
  done,       // 🟢 check-in feito no dia certo
  recovered,  // 🟢 (com indicação) — recuperado via anúncio/Premium
  missed,     // 🔴 perdido, ainda recuperável
  today,      // 🟠 hoje, ainda sem check-in
  future,     // ⚪ dia futuro, bloqueado
  beforeStart,// dias antes do piso de recuperação
}

class CheckinDay {
  final DateTime date;
  final CheckinDayStatus status;
  final int xpAwarded;

  const CheckinDay({
    required this.date,
    required this.status,
    this.xpAwarded = 0,
  });
}

// ═══════════════════════════════════════════════════════════════════
// RESULTADO DE UMA AÇÃO DE CHECK-IN (para acionar animação/snackbar)
// ═══════════════════════════════════════════════════════════════════
class CheckinResult {
  final bool success;
  final int xpGained;
  final int bonusXp;
  final int streak;
  final String? bonusLabel; // ex.: "Sequência de 7 dias!"
  final String? error;

  /// Recompensa visual desbloqueada por esta ação (marco atingido
  /// pela PRIMEIRA vez), ou null.
  final CheckinRewardDef? unlockedReward;

  const CheckinResult({
    required this.success,
    this.xpGained = 0,
    this.bonusXp = 0,
    this.streak = 0,
    this.bonusLabel,
    this.error,
    this.unlockedReward,
  });
}

// ═══════════════════════════════════════════════════════════════════
// RESULTADO PURO DO CÁLCULO DE SEQUÊNCIA
// ═══════════════════════════════════════════════════════════════════
/// Saída de [CheckinService.computeStreaks]. Contém só números e
/// datas — não toca no Firestore, então é 100% testável.
class StreakComputation {
  /// Sequência atual (termina hoje, ou ontem se hoje ainda não foi
  /// feito). Zero se o último dia coberto foi antes de ontem.
  final int current;

  /// Maior sequência encontrada em TODO o histórico.
  final int longest;

  /// Último dia coberto ('yyyy-MM-dd'), ou null se não há registros.
  final String? lastDate;

  /// Primeiro dia coberto ('yyyy-MM-dd'), ou null.
  final String? firstDate;

  /// Quantos dias distintos existem no histórico.
  final int totalDays;

  /// Quantos desses dias são 'recovered'.
  final int recoveredDays;

  const StreakComputation({
    required this.current,
    required this.longest,
    required this.lastDate,
    required this.firstDate,
    required this.totalDays,
    required this.recoveredDays,
  });
}

/// Relatório de uma reconstrução, para que nada seja alterado
/// "às escuras".
class RebuildReport {
  final bool ran;
  final bool changed;
  final int daysFound;
  final int recoveredDaysFound;
  final String? firstDate;
  final String? lastDate;
  final int oldStreak;
  final int newStreak;
  final int oldLongest;
  final int newLongest;
  final String? error;

  const RebuildReport({
    required this.ran,
    required this.changed,
    this.daysFound = 0,
    this.recoveredDaysFound = 0,
    this.firstDate,
    this.lastDate,
    this.oldStreak = 0,
    this.newStreak = 0,
    this.oldLongest = 0,
    this.newLongest = 0,
    this.error,
  });

  const RebuildReport.skipped()
      : ran = false,
        changed = false,
        daysFound = 0,
        recoveredDaysFound = 0,
        firstDate = null,
        lastDate = null,
        oldStreak = 0,
        newStreak = 0,
        oldLongest = 0,
        newLongest = 0,
        error = null;
}

// ═══════════════════════════════════════════════════════════════════
// SERVIÇO DE CHECK-IN DIÁRIO
// ═══════════════════════════════════════════════════════════════════
// Estrutura no Firestore (não interfere no restante de
// users_xp/{uid}):
//
//   users_xp/{uid}
//     checkinStreak        (int)    — dias consecutivos atuais
//     longestCheckinStreak (int)    — recorde pessoal
//     lastCheckinDate      (string) — 'yyyy-MM-dd' do último dia
//                                     coberto (feito OU recuperado)
//     checkinFirstDate     (string) — 'yyyy-MM-dd' do 1º dia coberto
//     equippedCheckinRewardId (string) — recompensa equipada
//
//   users_xp/{uid}/checkins/{yyyy-MM-dd}   (subcoleção)
//     status      'done' | 'recovered'
//     xpAwarded   int
//     timestamp   serverTimestamp()
//
// Fonte da verdade: a SUBCOLEÇÃO. Os campos-resumo do doc principal
// são só cache para não reler tudo a toda hora — e podem ser
// recalculados a qualquer momento por rebuildStreakFromHistory().
class CheckinService {
  static final CheckinService _instance = CheckinService._internal();
  factory CheckinService() => _instance;
  CheckinService._internal();

  final FirebaseFirestore _db = FirebaseFirestore.instance;
  final FirebaseAuth _auth = FirebaseAuth.instance;

  // ── XP base por check-in e bônus de marco de sequência ────────────
  // Os mesmos valores estão espelhados na regra do Firestore
  // (isValidCheckinXp) para que o cliente nunca possa gravar um
  // valor diferente do esperado. Os bônus vêm do catálogo de
  // recompensas (CheckinRewardsConfig), fonte única de verdade.
  static const int baseXp = 10;

  static int bonusForStreak(int streak) =>
      CheckinRewardsConfig.bonusForStreak(streak);

  static String? bonusLabelForStreak(int streak) {
    final reward = CheckinRewardsConfig.forStreak(streak);
    if (reward == null) return null;
    // O marco máximo é o ÚLTIMO da lista do mês corrente — seu
    // requiredStreak já reflete o calendário real (28/29/30/31),
    // então comparar com o marco em si (em vez de um "31" fixo)
    // continua correto em qualquer mês.
    final isMaxMilestone = CheckinRewardsConfig.currentMonthList.last.id ==
        reward.id;
    if (isMaxMilestone) {
      return 'Mês inteiro de sequência — Sol do Horizonte! ☀️';
    }
    if (streak >= 24) return 'Sequência de $streak dias — ${reward.name}! 🏆';
    return 'Sequência de $streak dias! 🔥';
  }

  // Marco especial: conquista permanente além do XP. É o ÚLTIMO
  // marco do catálogo do mês corrente, cujo requiredStreak já se
  // adapta ao calendário real (30 em abril, 28/29 em fevereiro, 31
  // em janeiro...) — nunca mais um "31" fixo.
  static bool isSpecialMilestone(int streak) =>
      streak > 0 && streak == CheckinRewardsConfig.currentMonthList.last.requiredStreak;

  DocumentReference<Map<String, dynamic>>? get _userDoc {
    final uid = _auth.currentUser?.uid;
    if (uid == null) return null;
    return _db.collection('users_xp').doc(uid);
  }

  CollectionReference<Map<String, dynamic>>? get _checkinsCol {
    final doc = _userDoc;
    if (doc == null) return null;
    return doc.collection('checkins');
  }

  String dateKey(DateTime d) =>
      '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  DateTime _todayDate() {
    final now = DateTime.now();
    return DateTime(now.year, now.month, now.day);
  }

  // ── Piso a partir de onde os dias perdidos podem ser recuperados.
  // Regra atual (PRESERVADA): qualquer dia do MÊS ATUAL é
  // recuperável para todo mundo. Meses anteriores continuam fora da
  // janela de recuperação — mas os check-ins que EXISTEM neles
  // continuam contando para a sequência e para o recorde.
  DateTime _recoverableFloor(DateTime today, DateTime? firstPossibleDate) {
    return DateTime(today.year, today.month, 1);
  }

  /// REGRA ÚNICA de "dia recuperável": um dia PASSADO (nunca hoje nem o
  /// futuro) que pertence ao MÊS ATUAL. Usada por [recoverDay]; as regras
  /// do Firestore repetem a mesma checagem contra o relógio do servidor.
  /// Meses anteriores não são recuperáveis (a sequência reinicia todo mês).
  static bool isRecoverableDay(DateTime day, DateTime today) {
    final d = DateTime(day.year, day.month, day.day);
    final t = DateTime(today.year, today.month, today.day);
    return d.isBefore(t) && d.year == t.year && d.month == t.month;
  }

  DateTime? _parseKey(String key) {
    try {
      final parts = key.split('-');
      if (parts.length != 3) return null;
      return DateTime(
          int.parse(parts[0]), int.parse(parts[1]), int.parse(parts[2]));
    } catch (_) {
      return null;
    }
  }

  // ═════════════════════════════════════════════════════════════════
  // CÁLCULO PURO DA SEQUÊNCIA (BASE MENSAL — mês civil atual)
  // ═════════════════════════════════════════════════════════════════
  /// Calcula sequência atual, recorde, primeiro/último dia a partir
  /// de um mapa `dateKey -> status` ('done' | 'recovered').
  ///
  /// Regras (mês civil — a sequência NUNCA atravessa a virada de mês):
  ///  • 'done' e 'recovered' contam IGUAL para a sequência.
  ///  • Dias consecutivos = dias de calendário adjacentes E que
  ///    pertencem ao MESMO mês/ano (dia 1 nunca emenda com o dia 31
  ///    do mês anterior, mesmo sendo "o dia seguinte" no calendário).
  ///  • A sequência ATUAL só é válida se o último dia coberto for
  ///    HOJE ou ONTEM (e, no caso de ontem, só se ontem ainda
  ///    pertencer ao mesmo mês de hoje — senão a virada de mês já a
  ///    zerou); caso contrário está quebrada (current = 0).
  ///  • O recorde ("longestCheckinStreak") é o maior trecho
  ///    consecutivo encontrado DENTRO DE UM ÚNICO MÊS, em todo o
  ///    histórico — não pode ser formado por dias de meses
  ///    diferentes. O recorde nunca diminui quando o mês vira: quem
  ///    já bateu 31 em janeiro mantém "recorde = 31" mesmo que
  ///    fevereiro só tenha 28 dias possíveis.
  ///  • O tamanho máximo de uma sequência mensal acompanha o
  ///    calendário real (28/29/30/31 dias) — isso é automático aqui
  ///    porque a quebra ocorre na virada de mês, não em um número
  ///    fixo.
  ///
  /// Função pura e estática: não acessa Firestore nem relógio (o
  /// "hoje" é injetado), então pode ser testada com dados fixos.
  static StreakComputation computeStreaks(
    Map<String, String> statusByDateKey, {
    required DateTime today,
  }) {
    DateTime? parse(String k) {
      try {
        final p = k.split('-');
        if (p.length != 3) return null;
        return DateTime(int.parse(p[0]), int.parse(p[1]), int.parse(p[2]));
      } catch (_) {
        return null;
      }
    }

    String fmt(DateTime d) =>
        '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

    final dates = <DateTime>[];
    int recovered = 0;
    statusByDateKey.forEach((k, status) {
      final d = parse(k);
      if (d == null) return;
      dates.add(d);
      if (status == 'recovered') recovered++;
    });

    if (dates.isEmpty) {
      return const StreakComputation(
        current: 0,
        longest: 0,
        lastDate: null,
        firstDate: null,
        totalDays: 0,
        recoveredDays: 0,
      );
    }

    dates.sort();

    // "Dia seguinte" por reconstrução Y/M/D — não usa Duration, então
    // horário de verão não quebra a comparação.
    bool isNextDay(DateTime prev, DateTime cur) =>
        cur == DateTime(prev.year, prev.month, prev.day + 1);

    // Dois dias só "emendam" a sequência se forem consecutivos NO
    // CALENDÁRIO e pertencerem ao MESMO mês/ano. Isso garante que
    // dia 1 de um mês nunca herde a sequência do último dia do mês
    // anterior (31/01 → 01/02 sempre quebra, mesmo sendo "dia
    // seguinte" cronologicamente).
    bool isSameMonthNextDay(DateTime prev, DateTime cur) =>
        isNextDay(prev, cur) &&
        prev.year == cur.year &&
        prev.month == cur.month;

    // Recorde: maior trecho consecutivo DENTRO DE UM MESMO MÊS, em
    // todo o histórico.
    int longest = 1;
    int run = 1;
    for (int i = 1; i < dates.length; i++) {
      if (isSameMonthNextDay(dates[i - 1], dates[i])) {
        run++;
      } else {
        run = 1;
      }
      if (run > longest) longest = run;
    }

    // Sequência atual: o trecho que termina no último dia coberto,
    // mas só vale se esse dia for hoje ou ontem E ontem ainda
    // pertencer ao mesmo mês civil de hoje (a virada de mês zera a
    // sequência mesmo que o último check-in tenha sido "ontem").
    final last = dates.last;
    final todayD = DateTime(today.year, today.month, today.day);
    final yesterday = DateTime(today.year, today.month, today.day - 1);
    int current = 0;
    final lastIsValidAnchor = last == todayD ||
        (last == yesterday && last.year == todayD.year && last.month == todayD.month);
    if (lastIsValidAnchor) {
      current = 1;
      for (int i = dates.length - 1; i > 0; i--) {
        if (isSameMonthNextDay(dates[i - 1], dates[i])) {
          current++;
        } else {
          break;
        }
      }
    }

    return StreakComputation(
      current: current,
      longest: longest,
      lastDate: fmt(last),
      firstDate: fmt(dates.first),
      totalDays: dates.length,
      recoveredDays: recovered,
    );
  }

  // ── Stream do resumo (streak, lastCheckinDate) ────────────────────
  // ÚNICO listener do doc de check-in. A tela e o drawer reaproveitam
  // este mesmo stream — não criar outro listener em users_xp/{uid}.
  Stream<Map<String, dynamic>> watchSummary() {
    final doc = _userDoc;
    if (doc == null) return const Stream.empty();
    return doc.snapshots().map((snap) => snap.data() ?? {});
  }

  // ── Carrega os check-ins de um mês (para pintar o calendário) ─────
  Future<Map<String, CheckinDay>> loadMonth(DateTime month) async {
    final col = _checkinsCol;
    if (col == null) return {};

    final first = DateTime(month.year, month.month, 1);
    final last = DateTime(month.year, month.month + 1, 0);

    final snap = await col
        .where(FieldPath.documentId, isGreaterThanOrEqualTo: dateKey(first))
        .where(FieldPath.documentId, isLessThanOrEqualTo: dateKey(last))
        .get();

    final result = <String, CheckinDay>{};
    for (final d in snap.docs) {
      final data = d.data();
      final date = _parseKey(d.id);
      if (date == null) continue;
      final statusStr = data['status'] as String? ?? 'done';
      result[d.id] = CheckinDay(
        date: date,
        status: statusStr == 'recovered'
            ? CheckinDayStatus.recovered
            : CheckinDayStatus.done,
        xpAwarded: (data['xpAwarded'] as num?)?.toInt() ?? 0,
      );
    }
    return result;
  }

  // ── Classifica um dia do calendário, cruzando os check-ins já
  // carregados com hoje/streak/data de início ────────────────────────
  CheckinDayStatus classifyDay({
    required DateTime day,
    required Map<String, CheckinDay> monthCheckins,
    required DateTime? firstPossibleDate,
  }) {
    final today = _todayDate();
    final key = dateKey(day);
    final recoverableFrom = _recoverableFloor(today, firstPossibleDate);

    if (day.isAfter(today)) return CheckinDayStatus.future;

    // Se existe um registro REAL para o dia, ele sempre é mostrado —
    // inclusive em meses anteriores (histórico verdadeiro). Só dias
    // SEM registro antes do piso ficam apagados (não recuperáveis).
    final existing = monthCheckins[key];
    if (existing != null) return existing.status;

    if (day.isBefore(recoverableFrom)) {
      return CheckinDayStatus.beforeStart;
    }

    if (day.isAtSameMomentAs(today)) return CheckinDayStatus.today;
    return CheckinDayStatus.missed;
  }

  // ═════════════════════════════════════════════════════════════════
  // RECONSTRUÇÃO HISTÓRICA
  // ═════════════════════════════════════════════════════════════════
  /// Relê TODOS os documentos reais de `checkins/` (uma única query)
  /// e recalcula sequência atual, recorde e último dia.
  ///
  /// Garantias:
  ///  • NUNCA cria check-ins: só usa documentos que já existem.
  ///  • NUNCA reduz o recorde já salvo.
  ///  • Só escreve no Firestore se algum valor realmente mudou.
  ///  • Não altera XP nem nível; restaura a conquista de mês completo.
  ///  • Sem histórico, preserva o resumo e só migra aquisições comprovadas.
  ///
  /// Custo: 1 leitura de coleção + 1 leitura do doc pai + no máximo
  /// 1 escrita. Por isso a tela só chama isto UMA vez por sessão
  /// (ver [ensureHistoryRebuilt]).
  Future<RebuildReport> rebuildStreakFromHistory() async {
    final doc = _userDoc;
    final col = _checkinsCol;
    if (doc == null || col == null) {
      return const RebuildReport(
          ran: false, changed: false, error: 'not_logged_in');
    }

    try {
      final userSnap = await doc.get();
      final user = userSnap.data() ?? {};

      final oldStreak = (user['checkinStreak'] as num?)?.toInt() ?? 0;
      final oldLongest = (user['longestCheckinStreak'] as num?)?.toInt() ?? 0;
      final oldLast = user['lastCheckinDate'] as String?;
      final oldFirst = user['checkinFirstDate'] as String?;

      // O ID do documento É a data — 1 query traz o histórico todo.
      final snap = await col.get();

      final statuses = <String, String>{};
      for (final d in snap.docs) {
        if (_parseKey(d.id) == null) continue; // ignora IDs que não são data
        statuses[d.id] = (d.data()['status'] as String?) ?? 'done';
      }

      // Migração idempotente: usa a conquista existente, o emblema
      // equipado ou um mês comprovadamente completo no histórico.
      final completedMonth = CheckinRewardsConfig.hasCompletedMonth(user) ||
          CheckinRewardsConfig.completedMonthInHistory(
            statuses, today: _todayDate());
      final achievements = user['achievements'];
      final restoreMonthAchievement = completedMonth &&
          !(achievements is List && achievements.contains(
              CheckinRewardsConfig.monthCompleteAchievement));

      // Sem nenhum documento real: nada a reconstruir. Não mexemos
      // no resumo existente (poderia apagar um dado legítimo).
      if (statuses.isEmpty) {
        if (restoreMonthAchievement) {
          await doc.update({
            'achievements': FieldValue.arrayUnion(
                [CheckinRewardsConfig.monthCompleteAchievement]),
          });
        }
        return RebuildReport(
          ran: true,
          changed: restoreMonthAchievement,
          daysFound: 0,
          oldStreak: oldStreak,
          newStreak: oldStreak,
          oldLongest: oldLongest,
          newLongest: oldLongest,
        );
      }

      final calc = computeStreaks(statuses, today: _todayDate());

      // Recorde nunca diminui.
      final newLongest =
          calc.longest > oldLongest ? calc.longest : oldLongest;
      final newStreak = calc.current;
      final newLast = calc.lastDate;
      final newFirst = calc.firstDate;

      final update = <String, dynamic>{
        if (restoreMonthAchievement)
          'achievements': FieldValue.arrayUnion(
              [CheckinRewardsConfig.monthCompleteAchievement]),
      };
      if (newStreak != oldStreak) update['checkinStreak'] = newStreak;
      if (newLongest != oldLongest) {
        update['longestCheckinStreak'] = newLongest;
      }
      if (newLast != null && newLast != oldLast) {
        update['lastCheckinDate'] = newLast;
      }
      // O 1º dia só recua (nunca avança): é o mais antigo conhecido.
      if (newFirst != null &&
          (oldFirst == null || newFirst.compareTo(oldFirst) < 0)) {
        update['checkinFirstDate'] = newFirst;
      }

      final changed = update.isNotEmpty;
      if (changed) {
        await doc.update(update);
      }

      // Mantém o lembrete local de sequência alinhado com o resumo
      // recém-calculado (não altera nada do check-in).
      unawaited(CheckinReminderService.instance.syncFromValues(
        streak: newStreak,
        lastCheckinDate: newLast ?? oldLast,
      ));

      return RebuildReport(
        ran: true,
        changed: changed,
        daysFound: calc.totalDays,
        recoveredDaysFound: calc.recoveredDays,
        firstDate: calc.firstDate,
        lastDate: calc.lastDate,
        oldStreak: oldStreak,
        newStreak: newStreak,
        oldLongest: oldLongest,
        newLongest: newLongest,
      );
    } catch (e) {
      return RebuildReport(ran: false, changed: false, error: e.toString());
    }
  }

  bool _rebuiltThisSession = false;

  /// Garante que a reconstrução rode no máximo UMA vez por sessão do
  /// app (evita reler a subcoleção a cada abertura da tela).
  Future<RebuildReport> ensureHistoryRebuilt() async {
    if (_rebuiltThisSession) return const RebuildReport.skipped();
    _rebuiltThisSession = true;
    final report = await rebuildStreakFromHistory();
    // Se falhou (rede, permissão), libera nova tentativa depois.
    if (!report.ran) _rebuiltThisSession = false;
    return report;
  }

  // ═════════════════════════════════════════════════════════════════
  // CHECK-IN DE HOJE
  // ═════════════════════════════════════════════════════════════════
  // A trava real contra check-in duplicado / manipulação de relógio
  // fica na regra do Firestore. Aqui fazemos a checagem otimista.
  //
  // Diferença importante para a versão antiga: quem já tinha
  // histórico real não "reinicia" — se o resumo diz 1 mas o dia de
  // ontem existe de verdade na subcoleção, recalculamos a partir
  // dos documentos antes de decidir a sequência.
  // ── CHECK-IN VIA BACKEND (Worker /v1/xp/checkin) ────────────────
  // O servidor soma o XP (base + bônus de marco, sem multiplicadores),
  // atualiza sequência/recorde e dedupa via ledger. O app NUNCA grava
  // XP aqui — em falha transitória, resposta nula ou erro, retorna
  // 'unknown' SEM cair no fluxo client-side (evita creditar o
  // check-in duas vezes se o servidor já tiver commitado).
  //
  // xpGained usa o baseXp da resposta (não o xp total): a tela do
  // check-in exibe xpGained e bonusXp em linhas separadas, então
  // usar o total contaria o bônus duas vezes na tela.
  Future<CheckinResult> _checkInTodayViaBackend({
    required DateTime today,
    required String todayKey,
  }) async {
    // Recorde anterior, para saber se a recompensa é um desbloqueio
    // novo (mesma comparação do fluxo client-side).
    var longestStreak = 0;
    var completedMonth = false;
    try {
      final snap = await _userDoc?.get();
      final data = snap?.data() ?? <String, dynamic>{};
      longestStreak = (data['longestCheckinStreak'] as num?)?.toInt() ?? 0;
      completedMonth = CheckinRewardsConfig.hasCompletedMonth(data);
    } catch (_) {
      // Sem o recorde, nenhuma recompensa é marcada como nova.
    }

    final res = await BackendClient.instance.post('/v1/xp/checkin', {
      'date': todayKey,
    });
    if (res == null) {
      return const CheckinResult(success: false, error: 'unknown');
    }
    final reason = res.body['reason'] as String?;
    if (reason == 'already_done' || reason == 'already_credited') {
      return const CheckinResult(success: false, error: 'already_done');
    }
    if (reason == 'clock_invalid') {
      return const CheckinResult(success: false, error: 'clock_invalid');
    }
    if (!res.ok || res.body['credited'] == false) {
      return const CheckinResult(success: false, error: 'unknown');
    }

    final streak = (res.body['streak'] as num?)?.toInt() ?? 0;
    final bonusXp = (res.body['bonusXp'] as num?)?.toInt() ?? 0;
    final totalXp = (res.body['xp'] as num?)?.toInt() ?? 0;
    final baseXpValue = (res.body['baseXp'] as num?)?.toInt() ??
        (totalXp - bonusXp >= 0 ? totalXp - bonusXp : totalXp);

    // Check-in feito: cancela o aviso de hoje e agenda o de amanhã
    // (lembrete local de sequência).
    unawaited(CheckinReminderService.instance.syncFromValues(
      streak: streak,
      lastCheckinDate: todayKey,
    ));

    // A recompensa é "nova" se este marco não estava desbloqueado
    // pelo recorde anterior. O servidor devolve o id de armazenamento
    // (ex.: 'checkin_faisca') quando o streak atinge um marco.
    CheckinRewardDef? unlockedReward;
    final reward = res.body['reward'];
    final rewardId = reward is Map ? reward['id'] as String? : null;
    if (rewardId != null) {
      final def =
          CheckinRewardsConfig.defForStorageKey(rewardId, month: today);
      if (def != null &&
          !CheckinRewardsConfig.isUnlocked(def, longestStreak,
              completedMonth: completedMonth)) {
        unlockedReward = def;
      }
    }

    return CheckinResult(
      success: true,
      xpGained: baseXpValue,
      bonusXp: bonusXp,
      streak: streak,
      bonusLabel: bonusLabelForStreak(streak),
      unlockedReward: unlockedReward,
    );
  }

  Future<CheckinResult> checkInToday() async {
    final doc = _userDoc;
    final col = _checkinsCol;
    if (doc == null || col == null) {
      return const CheckinResult(success: false, error: 'not_logged_in');
    }

    final today = _todayDate();
    final todayKey = dateKey(today);

    // BACKEND (Worker /v1/xp/checkin): o servidor soma o XP, atualiza
    // a sequência e dedupa. Sem backend configurado, segue o fluxo
    // client-side abaixo, intocado.
    if (BackendClient.isConfigured) {
      return _checkInTodayViaBackend(today: today, todayKey: todayKey);
    }

    try {
      final snap = await doc.get();
      final data = snap.data() ?? {};
      final lastCheckinDate = data['lastCheckinDate'] as String?;

      if (lastCheckinDate == todayKey) {
        return const CheckinResult(success: false, error: 'already_done');
      }

      final currentStreak = (data['checkinStreak'] as num?)?.toInt() ?? 0;
      final longestStreak =
          (data['longestCheckinStreak'] as num?)?.toInt() ?? 0;

      // Sequência continua se o último dia coberto foi ONTEM E ontem
      // ainda pertence ao MESMO mês/ano de hoje. Na virada de mês
      // (ex.: ontem = 31/01, hoje = 01/02) a sequência SEMPRE reinicia
      // em 1, mesmo sendo "o dia seguinte" no calendário.
      int newStreak = 1;
      if (lastCheckinDate != null) {
        final lastDate = _parseKey(lastCheckinDate);
        if (lastDate != null) {
          final expectedNext =
              DateTime(lastDate.year, lastDate.month, lastDate.day + 1);
          final sameMonth =
              lastDate.year == today.year && lastDate.month == today.month;
          if (expectedNext == today && sameMonth) {
            newStreak = currentStreak + 1;
          }
        }
      }

      // Segurança extra: resumo desatualizado (caso típico de quem já
      // tinha histórico antes do sistema atual). Uma leitura do doc
      // de ontem evita quebrar a sequência à toa — mas só se ontem
      // ainda pertencer ao mesmo mês civil de hoje. Se hoje é dia 1,
      // "ontem" é do mês anterior e NÃO deve emendar a sequência,
      // mesmo que o documento exista de verdade no histórico.
      final yesterday = DateTime(today.year, today.month, today.day - 1);
      final yesterdaySameMonth =
          yesterday.year == today.year && yesterday.month == today.month;
      if (newStreak == 1 && yesterdaySameMonth) {
        final yKey = dateKey(yesterday);
        final ySnap = await col.doc(yKey).get();
        if (ySnap.exists) {
          final rebuilt = await rebuildStreakFromHistory();
          newStreak = (rebuilt.ran && rebuilt.newStreak > 0)
              ? rebuilt.newStreak + 1
              : 2;
        }
      }

      final bonus = bonusForStreak(newStreak);
      final totalXp = baseXp + bonus;
      final effectiveLongest =
          longestStreak > newStreak ? longestStreak : newStreak;

      final checkinDoc = col.doc(todayKey);

      await _db.runTransaction((tx) async {
        final freshSnap = await tx.get(doc);
        final freshData = freshSnap.data() ?? {};
        final freshLast = freshData['lastCheckinDate'] as String?;
        if (freshLast == todayKey) {
          throw StateError('already_done');
        }
        final freshLongest =
            (freshData['longestCheckinStreak'] as num?)?.toInt() ?? 0;
        final finalLongest =
            freshLongest > effectiveLongest ? freshLongest : effectiveLongest;

        tx.set(checkinDoc, {
          'status': 'done',
          'xpAwarded': totalXp,
          'timestamp': FieldValue.serverTimestamp(),
        });

        // XP e nível gravados juntos (antes só o XP subia e o nível
        // ficava desatualizado até a próxima abertura do app). Com
        // override de nível do admin ativo o nível não acompanha o XP.
        final freshTotalXp = (freshData['totalXp'] as num?)?.toInt() ?? 0;
        final newTotalXp = freshTotalXp + totalXp;

        tx.update(doc, {
          'totalXp': newTotalXp,
          if (freshData['adminOverrideActive'] != true)
            'level': XpService.levelFromXp(newTotalXp),
          'lastActivity': FieldValue.serverTimestamp(),
          'lastCheckinDate': todayKey,
          'checkinStreak': newStreak,
          'longestCheckinStreak': finalLongest,
          if (freshData['checkinFirstDate'] == null)
            'checkinFirstDate': todayKey,
          if (newStreak == CheckinRewardsConfig.daysInMonth(today) ||
              CheckinRewardsConfig.hasCompletedMonth(freshData))
            'achievements': FieldValue.arrayUnion(
                [CheckinRewardsConfig.monthCompleteAchievement]),
        });
      });

      // Check-in feito: cancela o aviso de hoje e agenda o de amanhã
      // (lembrete local de sequência).
      unawaited(CheckinReminderService.instance.syncFromValues(
        streak: newStreak,
        lastCheckinDate: todayKey,
      ));

      // A recompensa é "nova" se este marco não estava desbloqueado
      // pelo recorde anterior.
      final reward = CheckinRewardsConfig.forStreak(newStreak, month: today);
      final isNewUnlock = reward != null &&
          !CheckinRewardsConfig.isUnlocked(reward, longestStreak,
              completedMonth: CheckinRewardsConfig.hasCompletedMonth(data));

      return CheckinResult(
        success: true,
        xpGained: baseXp,
        bonusXp: bonus,
        streak: newStreak,
        bonusLabel: bonusLabelForStreak(newStreak),
        unlockedReward: isNewUnlock ? reward : null,
      );
    } catch (e) {
      if (e is StateError && e.message == 'already_done') {
        return const CheckinResult(success: false, error: 'already_done');
      }
      // As regras do Firestore só aceitam o dia de HOJE segundo o relógio
      // do servidor (com folga de ±1 dia por fuso). Relógio do aparelho
      // adiantado/atrasado cai aqui.
      if (e is FirebaseException && e.code == 'permission-denied') {
        return const CheckinResult(success: false, error: 'clock_invalid');
      }
      return const CheckinResult(success: false, error: 'unknown');
    }
  }

  // ═════════════════════════════════════════════════════════════════
  // RECUPERAÇÃO DE DIA PERDIDO
  // ═════════════════════════════════════════════════════════════════
  // Chamar SÓ depois do anúncio concluído (onUserEarnedReward) ou
  // direto para Premium/Ultra (a vantagem Premium É pular o anúncio).
  //
  // REGRAS (valem aqui no serviço, não só na tela, e também nas regras
  // do Firestore):
  //   • só dias PERDIDOS do MÊS ATUAL — nunca hoje, futuro, nem meses
  //     anteriores (a sequência reinicia todo mês);
  //   • cada dia existe uma única vez (id do documento = a data);
  //   • recuperar vale baseXp (10 XP), sem bônus de sequência.
  //
  // ATOMICIDADE: o registro do dia, o resumo (sequência/recorde/último
  // dia/conquista) e o XP + nível são gravados numa ÚNICA transação.
  // Antes eram duas etapas: se a segunda falhasse (sem internet), o dia
  // ficava marcado como recuperado mas sem XP e com a sequência velha.
  //
  // Custo: uma query só com os dias do MÊS ATUAL (no máximo 31), a mesma
  // computeStreaks da reconstrução do histórico.
  // ── RECUPERAÇÃO VIA BACKEND (Worker /v1/xp/checkin/recover) ─────
  // Mesmo padrão do check-in via backend: o servidor registra o dia,
  // soma os 10 XP base e recalcula a sequência. Em falha transitória,
  // resposta nula ou erro, retorna 'unknown' SEM cair no fluxo
  // client-side (evita duplicar a recuperação).
  //
  // A resposta do Worker não traz recompensa desbloqueada, então
  // (diferente do fluxo client-side) a recuperação via backend não
  // exibe a animação de marco — ver pendências no relatório.
  Future<CheckinResult> _recoverDayViaBackend({
    required String key,
    required String todayKey,
  }) async {
    final res = await BackendClient.instance.post('/v1/xp/checkin/recover', {
      'date': key,
      'today': todayKey,
    });
    if (res == null) {
      return const CheckinResult(success: false, error: 'unknown');
    }
    final reason = res.body['reason'] as String?;
    if (reason == 'invalid_day') {
      return const CheckinResult(success: false, error: 'invalid_day');
    }
    if (reason == 'already_done' || reason == 'already_credited') {
      return const CheckinResult(success: false, error: 'already_done');
    }
    if (reason == 'clock_invalid') {
      return const CheckinResult(success: false, error: 'clock_invalid');
    }
    if (!res.ok || res.body['credited'] == false) {
      return const CheckinResult(success: false, error: 'unknown');
    }

    final streak = (res.body['streak'] as num?)?.toInt() ?? 0;
    final xp = (res.body['xp'] as num?)?.toInt() ?? 0;

    // Recuperar um dia muda a sequência: realinha o lembrete local
    // com o resumo atualizado pelo servidor.
    String? lastCheckinDate;
    try {
      final snap = await _userDoc?.get();
      lastCheckinDate = snap?.data()?['lastCheckinDate'] as String?;
    } catch (_) {
      // Sem o resumo, o lembrete sincroniza só com a sequência.
    }
    unawaited(CheckinReminderService.instance.syncFromValues(
      streak: streak,
      lastCheckinDate: lastCheckinDate,
    ));

    return CheckinResult(
      success: true,
      xpGained: xp,
      streak: streak,
    );
  }

  Future<CheckinResult> recoverDay(DateTime day) async {
    final doc = _userDoc;
    final col = _checkinsCol;
    if (doc == null || col == null) {
      return const CheckinResult(success: false, error: 'not_logged_in');
    }

    final today = _todayDate();
    final targetDate = DateTime(day.year, day.month, day.day);
    final monthStart = _recoverableFloor(today, null);
    if (!isRecoverableDay(targetDate, today)) {
      return const CheckinResult(success: false, error: 'invalid_day');
    }

    final key = dateKey(targetDate);

    // BACKEND (Worker /v1/xp/checkin/recover): o servidor registra o
    // dia e soma o XP. Sem backend configurado, segue o fluxo
    // client-side abaixo, intocado.
    if (BackendClient.isConfigured) {
      return _recoverDayViaBackend(key: key, todayKey: dateKey(today));
    }

    final checkinDoc = col.doc(key);

    try {
      final monthSnap = await col
          .where(FieldPath.documentId,
              isGreaterThanOrEqualTo: dateKey(monthStart))
          .where(FieldPath.documentId, isLessThanOrEqualTo: dateKey(today))
          .get();
      final statuses = <String, String>{};
      for (final d in monthSnap.docs) {
        if (_parseKey(d.id) == null) continue;
        statuses[d.id] = (d.data()['status'] as String?) ?? 'done';
      }
      if (statuses.containsKey(key)) {
        return const CheckinResult(success: false, error: 'already_done');
      }

      final withRecovered = <String, String>{...statuses, key: 'recovered'};
      final calc = computeStreaks(withRecovered, today: today);

      var longestBefore = 0;
      var newLongest = 0;
      var completedBefore = false;
      var completedAfter = false;
      String? newLast;

      await _db.runTransaction((tx) async {
        final freshExisting = await tx.get(checkinDoc);
        if (freshExisting.exists) {
          throw StateError('already_done');
        }
        final userSnap = await tx.get(doc);
        final user = userSnap.data() ?? <String, dynamic>{};

        longestBefore = (user['longestCheckinStreak'] as num?)?.toInt() ?? 0;
        newLongest = calc.longest > longestBefore ? calc.longest : longestBefore;

        completedBefore = CheckinRewardsConfig.hasCompletedMonth(user);
        completedAfter = completedBefore ||
            CheckinRewardsConfig.completedMonthInHistory(withRecovered,
                today: today);

        // lastCheckinDate só avança (recuperar um dia antigo não a
        // "volta" para trás).
        final currentLast = user['lastCheckinDate'] as String?;
        newLast = (currentLast == null || key.compareTo(currentLast) > 0)
            ? key
            : currentLast;

        // O 1º dia só recua (nunca avança): é o mais antigo conhecido.
        final oldFirst = user['checkinFirstDate'] as String?;
        final newFirst =
            (oldFirst == null || key.compareTo(oldFirst) < 0) ? key : oldFirst;

        final newTotalXp =
            ((user['totalXp'] as num?)?.toInt() ?? 0) + baseXp;

        tx.set(checkinDoc, {
          'status': 'recovered',
          'xpAwarded': baseXp,
          'timestamp': FieldValue.serverTimestamp(),
        });
        tx.update(doc, {
          'totalXp': newTotalXp,
          if (user['adminOverrideActive'] != true)
            'level': XpService.levelFromXp(newTotalXp),
          'lastActivity': FieldValue.serverTimestamp(),
          'checkinStreak': calc.current,
          'longestCheckinStreak': newLongest,
          'lastCheckinDate': newLast,
          if (newFirst != oldFirst) 'checkinFirstDate': newFirst,
          if (completedAfter)
            'achievements': FieldValue.arrayUnion(
                [CheckinRewardsConfig.monthCompleteAchievement]),
        });
      });

      // Recuperar um dia muda a sequência: realinha o lembrete local.
      unawaited(CheckinReminderService.instance.syncFromValues(
        streak: calc.current,
        lastCheckinDate: newLast,
      ));

      // Recuperar pode empurrar o recorde por cima de um marco.
      CheckinRewardDef? newlyUnlocked;
      for (final r in CheckinRewardsConfig.currentMonthList) {
        if (!CheckinRewardsConfig.isUnlocked(r, longestBefore,
                completedMonth: completedBefore) &&
            CheckinRewardsConfig.isUnlocked(r, newLongest,
                completedMonth: completedAfter)) {
          newlyUnlocked = r; // fica com o mais alto atingido agora
        }
      }

      return CheckinResult(
        success: true,
        xpGained: baseXp,
        streak: calc.current,
        unlockedReward: newlyUnlocked,
      );
    } catch (e) {
      if (e is StateError && e.message == 'already_done') {
        return const CheckinResult(success: false, error: 'already_done');
      }
      if (e is FirebaseException && e.code == 'permission-denied') {
        return const CheckinResult(success: false, error: 'clock_invalid');
      }
      return const CheckinResult(success: false, error: 'unknown');
    }
  }

  // ── Quantos dias perdidos existem entre o piso de recuperação e
  // hoje (exclusive hoje) ────────────────────────────────────────────
  Future<int> countRecoverableDays({
    required DateTime? firstPossibleDate,
  }) async {
    final col = _checkinsCol;
    if (col == null) return 0;

    final today = _todayDate();
    final start = _recoverableFloor(today, firstPossibleDate);

    final totalDaysSpan = today.difference(start).inDays; // exclui hoje
    if (totalDaysSpan <= 0) return 0;

    final snap = await col
        .where(FieldPath.documentId, isGreaterThanOrEqualTo: dateKey(start))
        .where(FieldPath.documentId, isLessThan: dateKey(today))
        .get();

    final coveredDays = snap.docs.length;
    final missed = totalDaysSpan - coveredDays;
    return missed < 0 ? 0 : missed;
  }

  // ═════════════════════════════════════════════════════════════════
  // RECOMPENSA EQUIPADA (independente do avatar VIP)
  // ═════════════════════════════════════════════════════════════════
  /// Equipa/desequipa uma recompensa do Check-in. Só grava se o
  /// usuário REALMENTE desbloqueou (recorde ou mês completo) — a checagem é
  /// feita aqui a partir do dado do servidor, não de um valor vindo
  /// da UI. Passe `null` para desequipar. Retorna true se gravou.
  Future<bool> setEquippedReward(String? storageKeyOrNull) async {
    final doc = _userDoc;
    if (doc == null) return false;

    try {
      if (storageKeyOrNull == null) {
        await doc.set(
          {
            'equippedCheckinRewardId': FieldValue.delete(),
            if (CheckinRewardsConfig.hasCompletedMonth(
                (await doc.get()).data() ?? {}))
              'achievements': FieldValue.arrayUnion(
                  [CheckinRewardsConfig.monthCompleteAchievement]),
          },
          SetOptions(merge: true),
        );
        return true;
      }

      final def = CheckinRewardsConfig.defForStorageKey(storageKeyOrNull);
      if (def == null) return false;

      final snap = await doc.get();
      final longest =
          (snap.data()?['longestCheckinStreak'] as num?)?.toInt() ?? 0;
      final completedMonth =
          CheckinRewardsConfig.hasCompletedMonth(snap.data() ?? {});
      if (!CheckinRewardsConfig.isUnlocked(def, longest,
          completedMonth: completedMonth)) return false;

      await doc.set(
        {
          'equippedCheckinRewardId': storageKeyOrNull,
          if (completedMonth)
            'achievements': FieldValue.arrayUnion(
                [CheckinRewardsConfig.monthCompleteAchievement]),
        },
        SetOptions(merge: true),
      );
      return true;
    } catch (_) {
      return false;
    }
  }
}