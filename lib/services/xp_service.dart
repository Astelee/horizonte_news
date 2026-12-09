import 'dart:async';
import 'dart:math' as math;
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import '../config/badge_config.dart';
import '../config/name_style_config.dart';
import '../config/premium_config.dart';
import 'backend_client.dart';
import 'private_profile_service.dart';
import 'xp_event_service.dart';

// ═══════════════════════════════════════════════════════════════════
// MODELO DE DADOS DO USUÁRIO XP
// ═══════════════════════════════════════════════════════════════════
class UserXpData {
  final int totalXp;
  final int level;
  final int xpInCurrentLevel;
  final int xpForNextLevel;
  final double progressPercent;
  final int totalSecondsOnline;
  final DateTime? lastActivity;
  final List<String> achievements;
  final Map<String, dynamic> stats;
  final Map<String, dynamic> dailyMissions;
  final String avatarId;
  final String? customTitle;
  final String? photoUrl;
  final String? username;
  final bool showAge;
  final PremiumTier premiumTier;
  final DateTime? premiumExpiresAt;
  // Avatar animado premium equipado (chave de PremiumAvatarId.storageKey).
  // Null = nenhum avatar premium equipado (usa foto/iniciais normais).
  final String? equippedPremiumAvatarId;
  // Recompensa visual do Check-in equipada (chave de
  // CheckinRewardId.storageKey). Independente do avatar VIP acima:
  // o usuário pode ter os dois equipados ao mesmo tempo.
  final String? equippedCheckinRewardId;
  // Pet visual equipado pelo usuário (pet_01 ... pet_30).
  final String? equippedPetId;
  // Personalização do NOME do assinante (cor/efeitos/intensidade).
  // Já vem filtrada pela assinatura (NameStyle.fromUserData usa
  // premiumTierFromData): sem plano vigente é sempre null.
  final NameStyle? nameStyle;

  const UserXpData({
    required this.totalXp,
    required this.level,
    required this.xpInCurrentLevel,
    required this.xpForNextLevel,
    required this.progressPercent,
    required this.totalSecondsOnline,
    this.lastActivity,
    this.achievements = const [],
    this.stats = const {},
    this.dailyMissions = const {},
    this.avatarId = 'animais_01',
    this.customTitle,
    this.photoUrl,
    this.username,
    this.showAge = false,
    this.premiumTier = PremiumTier.none,
    this.premiumExpiresAt,
    this.equippedPremiumAvatarId,
    this.equippedCheckinRewardId,
    this.equippedPetId,
    this.nameStyle,
  });

  factory UserXpData.empty() => const UserXpData(
        totalXp: 0,
        level: 1,
        xpInCurrentLevel: 0,
        // Valor real de XP para sair do nível 1 na curva atual (era
        // 100, herdado do sistema antigo de 100 níveis).
        xpForNextLevel: 35,
        progressPercent: 0.0,
        totalSecondsOnline: 0,
        avatarId: 'animais_01',
        customTitle: null,
      );

  // ── copyWith para substituir o nível, avatar ou título ────────────
  UserXpData copyWith({
    int? level,
    String? avatarId,
    String? customTitle,
    String? photoUrl,
    String? username,
    bool? showAge,
    PremiumTier? premiumTier,
    DateTime? premiumExpiresAt,
    String? equippedPremiumAvatarId,
    bool clearEquippedPremiumAvatar = false,
    String? equippedCheckinRewardId,
    bool clearEquippedCheckinReward = false,
    String? equippedPetId,
    bool clearEquippedPet = false,
    NameStyle? nameStyle,
    bool clearNameStyle = false,
  }) {
    return UserXpData(
      totalXp: totalXp,
      level: level ?? this.level,
      xpInCurrentLevel: xpInCurrentLevel,
      xpForNextLevel: xpForNextLevel,
      progressPercent: progressPercent,
      totalSecondsOnline: totalSecondsOnline,
      lastActivity: lastActivity,
      achievements: achievements,
      stats: stats,
      dailyMissions: dailyMissions,
      avatarId: avatarId ?? this.avatarId,
      customTitle: customTitle ?? this.customTitle,
      photoUrl: photoUrl ?? this.photoUrl,
      username: username ?? this.username,
      showAge: showAge ?? this.showAge,
      premiumTier: premiumTier ?? this.premiumTier,
      premiumExpiresAt: premiumExpiresAt ?? this.premiumExpiresAt,
      equippedPremiumAvatarId: clearEquippedPremiumAvatar
          ? null
          : (equippedPremiumAvatarId ?? this.equippedPremiumAvatarId),
      equippedCheckinRewardId: clearEquippedCheckinReward
          ? null
          : (equippedCheckinRewardId ?? this.equippedCheckinRewardId),
      equippedPetId: clearEquippedPet ? null : (equippedPetId ?? this.equippedPetId),
      nameStyle: clearNameStyle ? null : (nameStyle ?? this.nameStyle),
    );
  }

  String get formattedTimeOnline {
    final h = totalSecondsOnline ~/ 3600;
    final m = (totalSecondsOnline % 3600) ~/ 60;
    if (h > 0) return '${h}h ${m}min';
    return '${m}min';
  }

  int get dailyArticles =>
      (dailyMissions['articlesRead'] as num?)?.toInt() ?? 0;
  int get dailyComments =>
      (dailyMissions['commentsPosted'] as num?)?.toInt() ?? 0;
  int get dailyShares =>
      (dailyMissions['articlesShared'] as num?)?.toInt() ?? 0;
  int get dailyMinutes =>
      (dailyMissions['minutesOnline'] as num?)?.toInt() ?? 0;

  /// Plano VIGENTE: premiumTier gravado, mas já considerando a data de
  /// vencimento. Passou do prazo → none (o campo no Firestore pode
  /// continuar gravado até o admin/backend limpar; a UI não deve confiar
  /// nele cru). Calculado a cada leitura, então vence mesmo com a tela
  /// já aberta (o provider notifica no horário do vencimento).
  PremiumTier get effectiveTier {
    final expires = premiumExpiresAt;
    if (expires != null && DateTime.now().isAfter(expires)) {
      return PremiumTier.none;
    }
    return premiumTier;
  }

  bool get isPremium => effectiveTier.isPremium;

  /// Avatar animado VIP que pode ser exibido: sem plano vigente, o
  /// avatar equipado fica oculto (volta a foto/iniciais), mesmo que a
  /// chave ainda esteja gravada. Se o usuário reassinar, ele volta.
  String? get activePremiumAvatarId =>
      isPremium ? equippedPremiumAvatarId : null;
}

// ═══════════════════════════════════════════════════════════════════
// MODELO DE CONQUISTA
// ═══════════════════════════════════════════════════════════════════
class Achievement {
  final String id;
  final String title;
  final String description;
  final String icon;
  final bool unlocked;

  const Achievement({
    required this.id,
    required this.title,
    required this.description,
    required this.icon,
    required this.unlocked,
  });
}

// ═══════════════════════════════════════════════════════════════════
// SERVIÇO PRINCIPAL DE XP
// ═══════════════════════════════════════════════════════════════════
class XpService {
  static final XpService _instance = XpService._internal();
  factory XpService() => _instance;
  XpService._internal();

  final FirebaseFirestore _db = FirebaseFirestore.instance;
  final FirebaseAuth _auth = FirebaseAuth.instance;

  // Tempo online: EXATAMENTE 2 XP por minuto completo (60 s), sem limite
  // diário e sem pausa por inatividade. NÃO recebe multiplicador de
  // assinatura (PRO/ULTRA) nem de evento — ver addXpForTime, que passa
  // applyMultipliers: false. Os multiplicadores continuam valendo para
  // leitura, comentário e compartilhamento.
  static const int _xpPerInterval = 2;
  static const int _intervalSeconds = 60;

  // ── Metas das missões diárias (usadas aqui e na tela de perfil) ────
  static const int missionArticlesTarget = 2;
  static const int missionCommentsTarget = 1;
  static const int missionSharesTarget = 1;
  static const int missionMinutesTarget = 1;

  // ── Tabela de níveis ─────────────────────────────────────────────
  // Sistema revisado: 30 níveis no total (antes eram 100, uma jornada
  // longa demais). Curva suave no início e crescente no fim, usando
  // expoente 2.15 — nível 5 fica em ~690 XP (poucas horas de uso +
  // missões diárias) e o teto (nível 30) em ~48.800 XP, uma meta de
  // semanas de uso ativo, não de anos.
  static const int maxLevel = 30;

  static int xpRequiredForLevel(int level) {
    if (level <= 1) return 0;
    final capped = level > maxLevel ? maxLevel : level;
    return (35 * math.pow(capped - 1, 2.15)).round();
  }

  static int xpRequiredForNextLevel(int level) {
    if (level >= maxLevel) return 0;
    return xpRequiredForLevel(level + 1) - xpRequiredForLevel(level);
  }

  static int levelFromXp(int totalXp) {
    int level = 1;
    while (level < maxLevel && xpRequiredForLevel(level + 1) <= totalXp) {
      level++;
    }
    return level;
  }

  static UserXpData buildXpData({
    required int totalXp,
    required int totalSecondsOnline,
    DateTime? lastActivity,
    List<String> achievements = const [],
    Map<String, dynamic> stats = const {},
    Map<String, dynamic> dailyMissions = const {},
    int? overrideLevel,
    String avatarId = 'animais_01',
    String? customTitle,
    String? photoUrl,
    String? username,
    bool showAge = false,
    PremiumTier premiumTier = PremiumTier.none,
    DateTime? premiumExpiresAt,
    String? equippedPremiumAvatarId,
    String? equippedCheckinRewardId,
    String? equippedPetId,
    NameStyle? nameStyle,
  }) {
    final calculatedLevel = levelFromXp(totalXp);
    final level = (overrideLevel ?? calculatedLevel).clamp(1, maxLevel).toInt();

    final xpAtThisLevel = xpRequiredForLevel(level);
    final xpAtNextLevel = xpRequiredForLevel(level + 1);
    final xpInCurrentLevel = totalXp - xpAtThisLevel;
    final xpForNextLevel = xpAtNextLevel - xpAtThisLevel;
    final progress = xpForNextLevel > 0
        ? (xpInCurrentLevel / xpForNextLevel).clamp(0.0, 1.0)
        : 1.0;

    return UserXpData(
      totalXp: totalXp,
      level: level,
      xpInCurrentLevel: xpInCurrentLevel,
      xpForNextLevel: xpForNextLevel,
      progressPercent: progress,
      totalSecondsOnline: totalSecondsOnline,
      lastActivity: lastActivity,
      achievements: achievements,
      stats: stats,
      dailyMissions: dailyMissions,
      avatarId: avatarId,
      customTitle: customTitle,
      photoUrl: photoUrl,
      username: username,
      showAge: showAge,
      premiumTier: premiumTier,
      premiumExpiresAt: premiumExpiresAt,
      equippedPremiumAvatarId: equippedPremiumAvatarId,
      equippedCheckinRewardId: equippedCheckinRewardId,
      equippedPetId: equippedPetId,
      nameStyle: nameStyle,
    );
  }

  DocumentReference<Map<String, dynamic>>? get _userDoc {
    final uid = _auth.currentUser?.uid;
    if (uid == null) return null;
    return _db.collection('users_xp').doc(uid);
  }

  String _todayString() {
    final now = DateTime.now();
    return '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
  }

  // ── Carrega dados do Firestore — respeita adminOverride ──────────
  Future<UserXpData> loadUserXpData() async {
    try {
      final doc = _userDoc;
      if (doc == null) return UserXpData.empty();

      final snap = await doc.get();
      if (!snap.exists || snap.data() == null) {
        await _initializeUser();
        return UserXpData.empty();
      }

      final data = snap.data()!;

      await _checkAndResetDailyMissions(doc, data);

      final snapUpdated = await doc.get();
      final dataUpdated = snapUpdated.data()!;

      final totalXp = (dataUpdated['totalXp'] as num?)?.toInt() ?? 0;
      final totalSeconds =
          (dataUpdated['totalSecondsOnline'] as num?)?.toInt() ?? 0;
      final achievements =
          List<String>.from(dataUpdated['achievements'] ?? []);
      final stats =
          Map<String, dynamic>.from(dataUpdated['stats'] ?? {});
      final dailyMissions =
          Map<String, dynamic>.from(dataUpdated['dailyMissions'] ?? {});
      final lastActivity =
          (dataUpdated['lastActivity'] as Timestamp?)?.toDate();
      final avatarId =
          (dataUpdated['avatarId'] as String?) ?? 'animais_01';
      final photoUrl = dataUpdated['photoUrl'] as String?;
      final username = dataUpdated['username'] as String?;
      final showAge = dataUpdated['showAge'] as bool? ?? false;

      // ── Lê override de nível do admin ────────────────────────────
      final overrideActive = dataUpdated['adminOverrideActive'] == true;
      final overrideLevel =
          overrideActive
              ? (dataUpdated['adminOverrideLevel'] as num?)?.toInt()
              : null;

      // ── Lê título/tag customizada do admin ───────────────────────
      final titleOverrideActive =
          dataUpdated['adminOverrideTitleActive'] == true;
      final customTitle = titleOverrideActive
          ? _parseCustomTitle(dataUpdated['adminOverrideTitleLevel'])
          : null;

      // ── Lê plano Premium (PRO/ULTRA) e sua expiração ─────────────
      final premiumTier =
          PremiumTierX.fromId(dataUpdated['premiumTier'] as String?);
      final premiumExpiresAt =
          (dataUpdated['premiumExpiresAt'] as Timestamp?)?.toDate();
      final equippedPremiumAvatarId =
          dataUpdated['equippedPremiumAvatarId'] as String?;
      final equippedCheckinRewardId =
          dataUpdated['equippedCheckinRewardId'] as String?;
      final equippedPetId = dataUpdated['equippedPetId'] as String?;

      final xpData = buildXpData(
        totalXp: totalXp,
        totalSecondsOnline: totalSeconds,
        lastActivity: lastActivity,
        achievements: achievements,
        stats: stats,
        dailyMissions: dailyMissions,
        overrideLevel: overrideLevel,
        avatarId: avatarId,
        customTitle: customTitle,
        photoUrl: photoUrl,
        username: username,
        showAge: showAge,
        premiumTier: premiumTier,
        premiumExpiresAt: premiumExpiresAt,
        equippedPremiumAvatarId: equippedPremiumAvatarId,
        equippedCheckinRewardId: equippedCheckinRewardId,
        equippedPetId: equippedPetId,
        nameStyle: NameStyle.fromUserData(dataUpdated),
      );

      // Só sincroniza level no Firestore se NÃO houver override ativo
      if (!overrideActive) {
        final savedLevel = (dataUpdated['level'] as num?)?.toInt() ?? 1;
        if (savedLevel != xpData.level) {
          doc.update({'level': xpData.level}).catchError((_) {});
        }
      }

      return xpData;
    } catch (e) {
      return UserXpData.empty();
    }
  }

  // ── Título customizado pelo admin ────────────────────────────────
  // O painel ADM grava `adminOverrideTitleLevel` como NÚMERO (nível de
  // referência cujo título será exibido). Aqui convertemos para o texto
  // do título. Também aceita String (formato legado) e nunca lança
  // exceção — um valor inesperado só faz o app usar o título padrão do
  // nível, em vez de zerar o perfil inteiro.
  static String? _parseCustomTitle(dynamic raw) {
    if (raw is num) return BadgeConfig.levelTitle(raw.toInt());
    if (raw is String) {
      final trimmed = raw.trim();
      if (trimmed.isEmpty) return null;
      final asInt = int.tryParse(trimmed);
      return asInt != null ? BadgeConfig.levelTitle(asInt) : trimmed;
    }
    return null;
  }

  // ── Converte um snapshot puro do Firestore em UserXpData ─────────
  // Mesma lógica de parsing do loadUserXpData, extraída para ser
  // reaproveitada pelo stream em tempo real (watchUserXpData).
  // Não dispara verificação de missões diárias nem sincroniza o
  // campo `level` — isso continua acontecendo só na leitura via
  // loadUserXpData (chamada no initialize() e nas ações de XP).
  UserXpData _parseSnapshotData(Map<String, dynamic> data) {
    final totalXp = (data['totalXp'] as num?)?.toInt() ?? 0;
    final totalSeconds = (data['totalSecondsOnline'] as num?)?.toInt() ?? 0;
    final achievements = List<String>.from(data['achievements'] ?? []);
    final stats = Map<String, dynamic>.from(data['stats'] ?? {});
    final dailyMissions =
        Map<String, dynamic>.from(data['dailyMissions'] ?? {});
    final lastActivity = (data['lastActivity'] as Timestamp?)?.toDate();
    final avatarId = (data['avatarId'] as String?) ?? 'animais_01';
    final photoUrl = data['photoUrl'] as String?;
    final username = data['username'] as String?;
    final showAge = data['showAge'] as bool? ?? false;

    final overrideActive = data['adminOverrideActive'] == true;
    final overrideLevel =
        overrideActive ? (data['adminOverrideLevel'] as num?)?.toInt() : null;

    final titleOverrideActive = data['adminOverrideTitleActive'] == true;
    final customTitle = titleOverrideActive
        ? _parseCustomTitle(data['adminOverrideTitleLevel'])
        : null;

    final premiumTier = PremiumTierX.fromId(data['premiumTier'] as String?);
    final premiumExpiresAt =
        (data['premiumExpiresAt'] as Timestamp?)?.toDate();
    final equippedPremiumAvatarId =
        data['equippedPremiumAvatarId'] as String?;
    final equippedCheckinRewardId =
        data['equippedCheckinRewardId'] as String?;
    final equippedPetId = data['equippedPetId'] as String?;

    return buildXpData(
      totalXp: totalXp,
      totalSecondsOnline: totalSeconds,
      lastActivity: lastActivity,
      achievements: achievements,
      stats: stats,
      dailyMissions: dailyMissions,
      overrideLevel: overrideLevel,
      avatarId: avatarId,
      customTitle: customTitle,
      photoUrl: photoUrl,
      username: username,
      showAge: showAge,
      premiumTier: premiumTier,
      premiumExpiresAt: premiumExpiresAt,
      equippedPremiumAvatarId: equippedPremiumAvatarId,
      equippedCheckinRewardId: equippedCheckinRewardId,
      equippedPetId: equippedPetId,
      nameStyle: NameStyle.fromUserData(data),
    );
  }

  // ── Stream em tempo real dos dados de XP/perfil do usuário ───────
  // Escuta o documento em users_xp com .snapshots(): qualquer mudança
  // (inclusive as feitas pelo admin no painel, como adminOverrideLevel/
  // adminOverrideActive) chega automaticamente, sem precisar reabrir
  // a tela ou o app. Usado pelo UserXpProvider para manter o perfil
  // sempre atualizado.
  Stream<UserXpData> watchUserXpData() {
    final doc = _userDoc;
    if (doc == null) return Stream.value(UserXpData.empty());

    return doc.snapshots().map((snap) {
      if (!snap.exists || snap.data() == null) {
        return UserXpData.empty();
      }
      try {
        return _parseSnapshotData(snap.data()!);
      } catch (e) {
        return UserXpData.empty();
      }
    });
  }

  Future<void> _checkAndResetDailyMissions(
    DocumentReference<Map<String, dynamic>> doc,
    Map<String, dynamic> data,
  ) async {
    final today = _todayString();
    final lastReset = data['lastMissionReset'] as String? ?? '';

    if (lastReset == today) return;

    int consecutiveDays =
        (data['stats']?['consecutiveDays'] as num?)?.toInt() ?? 0;

    if (lastReset.isNotEmpty) {
      try {
        final lastDate = DateTime.parse(lastReset);
        final todayDate = DateTime.now();
        final diff = todayDate
            .difference(
                DateTime(lastDate.year, lastDate.month, lastDate.day))
            .inDays;

        if (diff == 1) {
          consecutiveDays += 1;
        } else if (diff > 1) {
          consecutiveDays = 1;
        }
      } catch (_) {
        consecutiveDays = 1;
      }
    } else {
      consecutiveDays = 1;
    }

    await doc.update({
      'lastMissionReset': today,
      'dailyMissions': {
        'articlesRead': 0,
        'commentsPosted': 0,
        'articlesShared': 0,
        'minutesOnline': 0,
        'rewardsCollected': <String>[],
      },
      'stats.consecutiveDays': consecutiveDays,
      'stats.lastLoginDate': today,
    });
  }

  Future<void> _initializeUser() async {
    final doc = _userDoc;
    if (doc == null) return;

    final user = _auth.currentUser;
    final today = _todayString();

    await doc.set({
      'uid': user?.uid ?? '',
      // E-mail NÃO fica no perfil público (users_xp é legível por todo
      // usuário logado): vai para users_private logo abaixo.
      'displayName': user?.displayName ?? '',
      'totalXp': 0,
      'level': 1,
      'totalSecondsOnline': 0,
      'avatarId': 'animais_01',
      'lastActivity': FieldValue.serverTimestamp(),
      'createdAt': FieldValue.serverTimestamp(),
      'achievements': ['first_login'],
      'lastMissionReset': today,
      'dailyMissions': {
        'articlesRead': 0,
        'commentsPosted': 0,
        'articlesShared': 0,
        'minutesOnline': 0,
        'rewardsCollected': <String>[],
      },
      'stats': {
        'articlesRead': 0,
        'articlesShared': 0,
        'commentsPosted': 0,
        'consecutiveDays': 1,
        'lastLoginDate': today,
      },
    });

    // Guarda o e-mail na área privada (só dono e admin leem).
    unawaited(PrivateProfileService.instance.migrateLegacyFields());
  }

  Future<UserXpData?> _incrementXpAndSave({
    required int xpGained,
    int? extraSeconds,
    Map<String, dynamic> extraFields = const {},
    bool applyMultipliers = true,
    String? dedupeField,
    String? dedupeId,
  }) async {
    final doc = _userDoc;
    if (doc == null) return UserXpData.empty();

    final update = <String, dynamic>{
      ...extraFields,
    };

    if (extraSeconds != null) {
      update['totalSecondsOnline'] = FieldValue.increment(extraSeconds);
    }

    final applied = await _applyXpGain(
      doc,
      xpGained,
      update,
      applyMultipliers: applyMultipliers,
      dedupeField: dedupeField,
      dedupeId: dedupeId,
    );
    // null = ação já recompensada antes (dedupe): nada foi gravado.
    if (!applied) return null;

    return loadUserXpData();
  }

  // ── Grava totalXp e level SEMPRE na mesma escrita, dentro de uma
  // TRANSAÇÃO ───────────────────────────────────────────────────────────
  // Antes: lia o documento, calculava o nível em cima de um total que
  // podia já estar velho e gravava `increment(ganho)` + esse nível. Duas
  // ações quase simultâneas (tempo online + leitura, por exemplo) faziam
  // o nível gravado não bater com o XP final. Agora a leitura, o cálculo
  // e a escrita acontecem na mesma transação: o Firestore refaz tudo se
  // o documento mudar no meio, então `totalXp` e `level` saem sempre
  // coerentes (as regras do Firestore recusam nível acima do que o XP
  // permite).
  //
  // A MESMA transação também faz a trava anti-duplicação ([dedupeField]/
  // [dedupeId], ex.: stats.articlesReadIds + id do post): antes a checagem
  // era uma leitura separada, e dois toques rápidos podiam pagar o XP
  // duas vezes.
  //
  // ── Multiplicadores de XP (Premium PRO 2x / ULTRA 8x + Evento) ──────
  // Aplicados aqui, no ponto único por onde passa todo ganho de XP
  // feito pelo usuário: leitura, comentário e compartilhamento.
  // Multiplicam juntos: XP base x plano x evento.
  //
  // NÃO se aplicam a ([applyMultipliers] = false):
  //   - Tempo online: sempre exatamente 2 XP por minuto.
  //   - Missões diárias: a recompensa é sempre o valor fixo original
  //     (25 / 40 / 15 / 20).
  //   - likeComment (XP fixo ao autor curtido, creditado pelo backend).
  //   - Check-in diário (CheckinService tem sua própria regra).
  //
  // Devolve false quando a ação já havia sido recompensada.
  Future<bool> _applyXpGain(
    DocumentReference<Map<String, dynamic>> doc,
    int xpGained,
    Map<String, dynamic> extraUpdate, {
    bool applyMultipliers = true,
    String? dedupeField,
    String? dedupeId,
  }) async {
    // O multiplicador de evento vem de outro documento: lido ANTES da
    // transação (a transação pode repetir o corpo várias vezes).
    final int eventMultiplier =
        applyMultipliers ? await XpEventService().currentMultiplier() : 1;

    return _db.runTransaction<bool>((tx) async {
      final snap = await tx.get(doc);
      final data = snap.data() ?? <String, dynamic>{};

      if (dedupeField != null && dedupeId != null) {
        final stats = data['stats'];
        final ids = stats is Map ? stats[dedupeField] : null;
        if (ids is List && ids.contains(dedupeId)) return false;
      }

      final overrideActive = data['adminOverrideActive'] == true;
      final currentTotalXp = (data['totalXp'] as num?)?.toInt() ?? 0;

      int gain = xpGained;
      if (applyMultipliers) {
        final tier = premiumTierFromData(data);
        gain = xpGained * tier.xpMultiplier * eventMultiplier;
      }
      final newTotalXp = currentTotalXp + gain;

      final update = <String, dynamic>{
        'totalXp': newTotalXp,
        'lastActivity': FieldValue.serverTimestamp(),
        ...extraUpdate,
      };

      // Só sincronizamos level junto quando não há override de admin
      // ativo (com override, o nível exibido é o do admin).
      if (!overrideActive) {
        update['level'] = levelFromXp(newTotalXp);
      }

      tx.update(doc, update);
      return true;
    });
  }

  Future<UserXpData> addXpForTime(int secondsActive) async {
    final intervals = secondsActive ~/ _intervalSeconds;
    if (intervals <= 0) return loadUserXpData();

    final xpGained = intervals * _xpPerInterval;
    final minutesActive = secondsActive ~/ 60;

    try {
      final updated = await _incrementXpAndSave(
        xpGained: xpGained,
        extraSeconds: secondsActive,
        // Tempo online = 2 XP por minuto, sem multiplicador de plano
        // nem de evento.
        applyMultipliers: false,
        extraFields: minutesActive > 0
            ? {
                'dailyMissions.minutesOnline':
                    FieldValue.increment(minutesActive),
              }
            : {},
      );
      if (updated == null) return loadUserXpData();
      await _checkMissionRewards(updated);
      await _checkAchievements(updated);
      return updated;
    } catch (e) {
      return loadUserXpData();
    }
  }

  /// Igual a [addXpForTime], mas informa se o crédito foi GRAVADO. O
  /// provider usa isso para devolver ao contador os segundos que não
  /// puderam ser salvos (sem internet) em vez de perdê-los.
  Future<bool> creditOnlineTime(int secondsActive) async {
    final intervals = secondsActive ~/ _intervalSeconds;
    if (intervals <= 0) return true;
    final doc = _userDoc;
    if (doc == null) return false;

    final minutesActive = secondsActive ~/ 60;
    try {
      final updated = await _incrementXpAndSave(
        xpGained: intervals * _xpPerInterval,
        extraSeconds: secondsActive,
        applyMultipliers: false,
        extraFields: minutesActive > 0
            ? {
                'dailyMissions.minutesOnline':
                    FieldValue.increment(minutesActive),
              }
            : {},
      );
      if (updated != null) {
        await _checkMissionRewards(updated);
        await _checkAchievements(updated);
      }
      return true;
    } catch (e) {
      debugPrint('Falha ao creditar tempo online: $e');
      return false;
    }
  }

  // ── Evita dar XP de novo pro mesmo post (trava por postId) ────────
  // Guarda os IDs já recompensados em stats.<field> — arrays pequenos,
  // já que só crescem com ações reais do usuário (não por visita).
  Future<bool> _alreadyAwarded(String statsField, String postId) async {
    final doc = _userDoc;
    if (doc == null) return true; // sem usuário logado, não premia
    final snap = await doc.get();
    final ids = List<String>.from(
        (snap.data()?['stats']?[statsField] as List?) ?? []);
    return ids.contains(postId);
  }

  Future<void> recordArticleRead(String postId) async {
    if (postId.isEmpty) return;
    try {
      if (await _alreadyAwarded('articlesReadIds', postId)) return;

      // BACKEND (Worker /v1/xp/read): o servidor soma o XP (com
      // multiplicadores), atualiza stats/dailyMissions e dedupa via
      // ledger. O app NUNCA soma XP localmente neste caminho.
      // Resposta nula (sem login) ou falha (ex.: transitória) NÃO
      // credita no cliente: evita pagar duas vezes se o servidor já
      // tiver commitado — a próxima leitura tenta de novo.
      if (BackendClient.isConfigured) {
        final res = await BackendClient.instance.post('/v1/xp/read', {
          'postId': postId,
        });
        if (res == null || !res.ok) return;
        final updated = await loadUserXpData();
        await _checkMissionRewards(updated);
        await _checkAchievements(updated);
        return;
      }

      final updated = await _incrementXpAndSave(
        xpGained: 5,
        dedupeField: 'articlesReadIds',
        dedupeId: postId,
        extraFields: {
          'stats.articlesRead': FieldValue.increment(1),
          'stats.articlesReadIds': FieldValue.arrayUnion([postId]),
          'dailyMissions.articlesRead': FieldValue.increment(1),
        },
      );
      if (updated == null) return; // já recompensado (outro toque/aparelho)
      await _checkMissionRewards(updated);
      await _checkAchievements(updated);
    } catch (_) {}
  }

  Future<void> recordShare({required String postId, String? postTitle}) async {
    if (postId.isEmpty) return;
    try {
      if (BackendClient.isConfigured) {
        // BACKEND (Worker /v1/xp/share): o servidor soma o XP e já
        // registra post_shares/sharers — por isso NÃO se chama
        // _recordPostShare neste caminho. A chamada é feita mesmo
        // quando o XP já foi pago antes: o servidor dedupa o XP mas
        // AINDA conta o compartilhamento no post (como o fluxo
        // client-side faz). Resposta nula ou falha NÃO credita no
        // cliente (evita duplicar se o servidor já tiver commitado);
        // a próxima tentativa é um novo compartilhamento.
        final res = await BackendClient.instance.post('/v1/xp/share', {
          'postId': postId,
        });
        if (res == null || !res.ok) return;
        final updated = await loadUserXpData();
        await _checkMissionRewards(updated);
        await _checkAchievements(updated);
        return;
      }

      if (await _alreadyAwarded('articlesSharedIds', postId)) {
        // Continua contando o compartilhamento no post (métrica pública),
        // só não dá XP de novo pro mesmo usuário.
        await _recordPostShare(postId: postId, postTitle: postTitle ?? '');
        return;
      }

      final updated = await _incrementXpAndSave(
        xpGained: 15,
        dedupeField: 'articlesSharedIds',
        dedupeId: postId,
        extraFields: {
          'stats.articlesShared': FieldValue.increment(1),
          'stats.articlesSharedIds': FieldValue.arrayUnion([postId]),
          'dailyMissions.articlesShared': FieldValue.increment(1),
        },
      );
      if (updated != null) {
        await _checkMissionRewards(updated);
        await _checkAchievements(updated);
      }
      await _recordPostShare(postId: postId, postTitle: postTitle ?? '');
    } catch (_) {}
  }

  // ── Registra QUAL post foi compartilhado (usado no Dashboard ADM) ──
  Future<void> _recordPostShare({
    required String postId,
    required String postTitle,
  }) async {
    final user = _auth.currentUser;
    if (user == null) return;
    try {
      // A marca do usuário (sharers/{uid}) e o contador vão no MESMO
      // batch: as regras só aceitam +1 no contador junto da marca, e no
      // máximo um compartilhamento contado a cada 30 s por usuário e
      // post. Passou do limite → o batch é recusado e nada é contado.
      final shareRef = _db.collection('post_shares').doc(postId);
      final batch = _db.batch();
      batch.set(
        shareRef.collection('sharers').doc(user.uid),
        {
          'userId': user.uid,
          'lastSharedAt': FieldValue.serverTimestamp(),
        },
        SetOptions(merge: true),
      );
      batch.set(
        shareRef,
        {
          'postId': postId,
          'postTitle': postTitle,
          'totalShares': FieldValue.increment(1),
          'lastSharedAt': FieldValue.serverTimestamp(),
        },
        SetOptions(merge: true),
      );
      await batch.commit();
    } catch (e) {
      debugPrint('Compartilhamento não contado no post: $e');
    }
  }

  /// XP por comentário enviado. Com backend configurado o XP é
  /// creditado pelo Worker (POST /v1/xp/comment), que confere a
  /// autoria e dedupa por comentário/resposta — o app só recarrega
  /// os dados e roda missões/conquistas. Resposta nula ou falha NÃO
  /// credita no cliente (evita duplicar se o servidor já tiver
  /// commitado). Sem backend, o fluxo client-side de sempre.
  Future<void> recordComment({
    required String postId,
    required String commentId,
    String? replyId,
  }) async {
    try {
      if (BackendClient.isConfigured) {
        final res = await BackendClient.instance.post('/v1/xp/comment', {
          'postId': postId,
          'commentId': commentId,
          if (replyId != null) 'replyId': replyId,
        });
        if (res == null || !res.ok) return;
        final updated = await loadUserXpData();
        await _checkMissionRewards(updated);
        await _checkAchievements(updated);
        return;
      }

      final updated = await _incrementXpAndSave(
        xpGained: 20,
        extraFields: {
          'stats.commentsPosted': FieldValue.increment(1),
          'dailyMissions.commentsPosted': FieldValue.increment(1),
        },
      );
      if (updated == null) return;
      await _checkMissionRewards(updated);
      await _checkAchievements(updated);
    } catch (_) {}
  }

  // ── XP por curtida em comentário ──────────────────────────────────
  // Quem GANHA o XP é o autor do comentário curtido, não quem curte.
  //
  // A curtida em si (documento likes/{uid} + likesCount) é uma transação
  // do próprio usuário: o doc de curtida serve de trava contra curtir duas
  // vezes, e as regras do Firestore só aceitam o +1 do contador junto da
  // criação desse documento.
  //
  // O XP do AUTOR é creditado depois, fora dessa transação, pelo BACKEND
  // (/v1/xp/like): o servidor confere a curtida, soma +5 e registra um
  // livro-razão que impede pagar de novo se a pessoa descurtir e curtir
  // outra vez. Escrever o XP de outra pessoa direto do app deixou de ser
  // permitido pelas regras (era possível somar XP e trocar o nível de
  // qualquer conta).
  // Constante de XP por curtida — a mesma do backend (COMMENT_LIKE_XP).
  static const int commentLikeXp = 5;

  Future<bool> likeComment({
    required String postId,
    required String commentId,
    required String authorUid,
    String? parentCommentId,
  }) async {
    final likerUid = _auth.currentUser?.uid;
    if (likerUid == null) return false;
    if (likerUid == authorUid) return false; // sem auto-curtida

    final baseRef = _db
        .collection('comments')
        .doc(postId)
        .collection('postComments');
    final commentRef = parentCommentId != null
        ? baseRef.doc(parentCommentId).collection('replies').doc(commentId)
        : baseRef.doc(commentId);
    final likeRef = commentRef.collection('likes').doc(likerUid);

    var created = false;
    try {
      await _db.runTransaction((tx) async {
        created = false; // a transação pode repetir o corpo
        final likeSnap = await tx.get(likeRef);
        if (likeSnap.exists) return; // já curtiu antes

        tx.set(likeRef, {
          'likerUid': likerUid,
          'createdAt': FieldValue.serverTimestamp(),
        });
        tx.update(commentRef, {'likesCount': FieldValue.increment(1)});
        created = true;
      });
    } catch (_) {
      return false;
    }

    if (created) {
      unawaited(_creditLikeXp(
        postId: postId,
        rootCommentId: parentCommentId ?? commentId,
        replyId: parentCommentId != null ? commentId : null,
        authorUid: authorUid,
      ));
    }
    return true;
  }

  /// Crédito do +5 XP ao autor da curtida recebida. Nunca lança exceção.
  Future<void> _creditLikeXp({
    required String postId,
    required String rootCommentId,
    required String? replyId,
    required String authorUid,
  }) async {
    try {
      if (BackendClient.isConfigured) {
        await BackendClient.instance.post('/v1/xp/like', {
          'postId': postId,
          'commentId': rootCommentId,
          if (replyId != null) 'replyId': replyId,
        });
        return;
      }

      // MODO ANTIGO (sem backend configurado): crédito direto, como antes.
      // As regras novas do Firestore recusam essa escrita — então, depois
      // de publicar as regras, o XP de curtida só funciona com o backend.
      final authorXpRef = _db.collection('users_xp').doc(authorUid);
      await _db.runTransaction((tx) async {
        final authorSnap = await tx.get(authorXpRef);
        if (!authorSnap.exists) return;
        final authorData = authorSnap.data() ?? {};
        final newTotalXp =
            ((authorData['totalXp'] as num?)?.toInt() ?? 0) + commentLikeXp;
        final authorUpdate = <String, dynamic>{'totalXp': newTotalXp};
        if (authorData['adminOverrideActive'] != true) {
          authorUpdate['level'] = levelFromXp(newTotalXp);
        }
        tx.update(authorXpRef, authorUpdate);
      });
    } catch (e) {
      debugPrint('XP de curtida não creditado: $e');
    }
  }

  Future<bool> unlikeComment({
    required String postId,
    required String commentId,
    required String likerUid,
    String? parentCommentId,
  }) async {
    final baseRef = _db
        .collection('comments')
        .doc(postId)
        .collection('postComments');
    final commentRef = parentCommentId != null
        ? baseRef.doc(parentCommentId).collection('replies').doc(commentId)
        : baseRef.doc(commentId);
    final likeRef = commentRef.collection('likes').doc(likerUid);

    try {
      await _db.runTransaction((tx) async {
        final likeSnap = await tx.get(likeRef);
        if (!likeSnap.exists) return;
        tx.delete(likeRef);
        tx.update(commentRef, {'likesCount': FieldValue.increment(-1)});
      });
      // Descurtir NÃO retira o XP já creditado ao autor — evita o
      // abuso de curtir/descurtir em loop para nunca gastar XP e
      // ainda assim tirar o contador de curtidas de alguém.
      return true;
    } catch (_) {
      return false;
    }
  }

  // ── AVATARES ANIMADOS PREMIUM ─────────────────────────────────────
  // Grava/limpa o avatar animado premium equipado pelo usuário. Só o
  // dono do documento escreve este campo (permitido pelas regras do
  // Firestore, já que não está na lista de campos restritos a admin),
  // e a validação de "é assinante?" acontece no cliente antes de
  // chamar este método (ver PremiumAvatarGalleryScreen) — o campo em
  // si não concede nada sozinho, é só a preferência salva de qual
  // avatar mostrar quando o usuário tem acesso.
  Future<void> setEquippedPremiumAvatar(String? avatarStorageKeyOrNull) async {
    final doc = _userDoc;
    if (doc == null) return;

    if (avatarStorageKeyOrNull == null) {
      await doc.set(
        {'equippedPremiumAvatarId': FieldValue.delete()},
        SetOptions(merge: true),
      );
    } else {
      await doc.set(
        {'equippedPremiumAvatarId': avatarStorageKeyOrNull},
        SetOptions(merge: true),
      );
    }
  }

  /// Grava o pet visual escolhido pelo usuário. O nível continua sendo
  /// controlado exclusivamente pelo sistema de XP; este campo guarda
  /// apenas a preferência visual.
  Future<void> setEquippedPet(String? petId) async {
    final doc = _userDoc;
    if (doc == null) return;

    if (petId == null) {
      await doc.set(
        {'equippedPetId': FieldValue.delete()},
        SetOptions(merge: true),
      );
    } else {
      await doc.set(
        {'equippedPetId': petId},
        SetOptions(merge: true),
      );
    }
  }

  // ── Recompensas das missões diárias ───────────────────────────────
  // Valores fixos (25 / 40 / 15 / 20), SEM multiplicador de VIP e SEM
  // multiplicador de evento. Cada recompensa é resgatada uma única vez
  // por dia: a conferência de "meta batida" e "já resgatada" e o
  // pagamento acontecem na MESMA transação, então chamadas
  // simultâneas (ex.: tempo online + leitura ao mesmo tempo) nunca
  // pagam a mesma missão duas vezes.
  Future<void> _checkMissionRewards(UserXpData _) async {
    final doc = _userDoc;
    if (doc == null) return;

    await _claimMissionReward(doc, 'articles', 25,
        (m) => _missionCount(m, 'articlesRead') >= missionArticlesTarget);
    await _claimMissionReward(doc, 'comments', 40,
        (m) => _missionCount(m, 'commentsPosted') >= missionCommentsTarget);
    await _claimMissionReward(doc, 'shares', 15,
        (m) => _missionCount(m, 'articlesShared') >= missionSharesTarget);
    await _claimMissionReward(doc, 'time', 20,
        (m) => _missionCount(m, 'minutesOnline') >= missionMinutesTarget);
  }

  int _missionCount(Map<String, dynamic> missions, String key) =>
      (missions[key] as num?)?.toInt() ?? 0;

  Future<void> _claimMissionReward(
    DocumentReference<Map<String, dynamic>> doc,
    String rewardKey,
    int xp,
    bool Function(Map<String, dynamic> missions) isComplete,
  ) async {
    try {
      await _db.runTransaction((tx) async {
        final snap = await tx.get(doc);
        final data = snap.data();
        if (data == null) return;

        final missions =
            Map<String, dynamic>.from(data['dailyMissions'] ?? {});
        final collected =
            List<String>.from(missions['rewardsCollected'] ?? []);

        if (collected.contains(rewardKey)) return; // já resgatada hoje
        if (!isComplete(missions)) return; // meta ainda não batida

        final overrideActive = data['adminOverrideActive'] == true;
        final currentTotalXp = (data['totalXp'] as num?)?.toInt() ?? 0;

        final update = <String, dynamic>{
          'totalXp': FieldValue.increment(xp),
          'lastActivity': FieldValue.serverTimestamp(),
          'dailyMissions.rewardsCollected':
              FieldValue.arrayUnion([rewardKey]),
        };
        if (!overrideActive) {
          update['level'] = levelFromXp(currentTotalXp + xp);
        }
        tx.update(doc, update);
      });
    } catch (_) {}
  }

  Future<void> _checkAchievements(UserXpData data) async {
    final doc = _userDoc;
    if (doc == null) return;

    final current = data.achievements;
    final toUnlock = <String>[];

    void unlock(String id, bool condition) {
      if (condition && !current.contains(id)) toUnlock.add(id);
    }

    // ── Horas online ──────────────────────────────────────────────
    unlock('1h_online', data.totalSecondsOnline >= 3600);
    unlock('10h_online', data.totalSecondsOnline >= 36000);
    unlock('50h_online', data.totalSecondsOnline >= 180000);
    unlock('100h_online', data.totalSecondsOnline >= 360000);

    // ── Artigos lidos — IDs batendo com BadgeConfig.achievementIcon
    // (articles_10/50/100/500, não 100_articles) ────────────────────
    final articlesRead = (data.stats['articlesRead'] as num?)?.toInt() ?? 0;
    unlock('articles_10', articlesRead >= 10);
    unlock('articles_50', articlesRead >= 50);
    unlock('articles_100', articlesRead >= 100);
    unlock('articles_500', articlesRead >= 500);

    // ── Compartilhamentos ────────────────────────────────────────────
    final shares = (data.stats['articlesShared'] as num?)?.toInt() ?? 0;
    unlock('first_share', shares >= 1);
    unlock('shares_10', shares >= 10);

    // ── Comentários ──────────────────────────────────────────────────
    final comments = (data.stats['commentsPosted'] as num?)?.toInt() ?? 0;
    unlock('first_comment', comments >= 1);
    unlock('comments_10', comments >= 10);
    unlock('comments_50', comments >= 50);

    // ── Sequência de dias consecutivos (já salva em stats.consecutiveDays,
    // só faltava usá-la para liberar as conquistas de streak) ───────────
    final consecutiveDays =
        (data.stats['consecutiveDays'] as num?)?.toInt() ?? 0;
    unlock('streak_7', consecutiveDays >= 7);
    unlock('streak_30', consecutiveDays >= 30);
    unlock('streak_100', consecutiveDays >= 100);

    // ── Nível ────────────────────────────────────────────────────────
    unlock('level_5', data.level >= 5);
    unlock('level_10', data.level >= 10);
    unlock('level_20', data.level >= 20);
    unlock('level_30', data.level >= 30);

    if (toUnlock.isNotEmpty) {
      await doc
          .update({'achievements': FieldValue.arrayUnion(toUnlock)});
    }
  }

  List<Achievement> getAllAchievements(List<String> unlocked) {
    return [
      Achievement(
        id: 'first_login',
        title: 'Primeiro Acesso',
        description: 'Entrou no Horizonte News pela primeira vez',
        icon: 'first_login',
        unlocked: unlocked.contains('first_login'),
      ),
      Achievement(
        id: '1h_online',
        title: '1 Hora Online',
        description: 'Ficou 1 hora ativo no aplicativo',
        icon: '1h_online',
        unlocked: unlocked.contains('1h_online'),
      ),
      Achievement(
        id: '10h_online',
        title: '10 Horas Online',
        description: 'Ficou 10 horas ativo no aplicativo',
        icon: '10h_online',
        unlocked: unlocked.contains('10h_online'),
      ),
      Achievement(
        id: 'articles_100',
        title: 'Leitor Dedicado',
        description: 'Leu 100 notícias no aplicativo',
        icon: 'articles_100',
        unlocked: unlocked.contains('articles_100') ||
            unlocked.contains('100_articles'),
      ),
      Achievement(
        id: 'first_share',
        title: 'Compartilhador',
        description: 'Compartilhou uma notícia pela primeira vez',
        icon: 'first_share',
        unlocked: unlocked.contains('first_share'),
      ),
      Achievement(
        id: 'first_comment',
        title: 'Comentarista',
        description: 'Realizou seu primeiro comentário',
        icon: 'first_comment',
        unlocked: unlocked.contains('first_comment'),
      ),
      Achievement(
        id: 'level_5',
        title: 'Veterano',
        description: 'Alcançou o nível 5',
        icon: 'level_5',
        unlocked: unlocked.contains('level_5'),
      ),
      Achievement(
        id: 'level_10',
        title: 'Lenda',
        description: 'Alcançou o nível 10',
        icon: 'level_10',
        unlocked: unlocked.contains('level_10'),
      ),
      Achievement(
        id: 'level_20',
        title: 'Mítico',
        description: 'Alcançou o nível 20',
        icon: 'level_20',
        unlocked: unlocked.contains('level_20'),
      ),
      Achievement(
        id: 'level_30',
        title: 'Horizonte Supremo',
        description: 'Alcançou o nível máximo: 30',
        icon: 'level_30',
        unlocked: unlocked.contains('level_30'),
      ),
    ];
  }

  // Título e ícone por nível vivem em BadgeConfig (config/badge_config.dart)
  // — era o sistema realmente usado nas telas e testado; os métodos
  // levelTitle/levelIcon que existiam aqui foram removidos por serem
  // um segundo sistema divergente que ninguém mais chama.
}