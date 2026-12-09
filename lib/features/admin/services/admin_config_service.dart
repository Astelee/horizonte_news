import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';

/// Lado admin das configurações globais do app: liga/desliga modo
/// manutenção e comentários, e gerencia quem tem acesso ao painel
/// admin (coleção `admins`).
class AdminConfigService {
  final _db = FirebaseFirestore.instance;

  DocumentReference<Map<String, dynamic>> get _configDoc =>
      _db.collection('app_config').doc('global');

  CollectionReference<Map<String, dynamic>> get _admins =>
      _db.collection('admins').withConverter<Map<String, dynamic>>(
            fromFirestore: (snap, _) => snap.data() ?? {},
            toFirestore: (data, _) => data,
          );

  Stream<DocumentSnapshot<Map<String, dynamic>>> configStream() {
    return _configDoc.snapshots();
  }

  Future<void> setMaintenanceMode({
    required bool enabled,
    String message = '',
  }) async {
    await _configDoc.set({
      'maintenanceMode': enabled,
      'maintenanceMessage': message,
    }, SetOptions(merge: true));

    await _log(enabled ? 'maintenance_on' : 'maintenance_off', 'global',
        extra: {'message': message});
  }

  Future<void> setCommentsEnabled(bool enabled) async {
    await _configDoc.set(
      {'commentsEnabled': enabled},
      SetOptions(merge: true),
    );
    await _log(enabled ? 'comments_enabled' : 'comments_disabled', 'global');
  }

  // ── Evento de XP em dobro/triplo ────────────────────────────────
  // Campos em app_config/global (ver XpEventService, que é quem lê):
  // xpEventEnabled, xpEventMultiplier (2 ou 3), xpEventStartsAt e
  // xpEventEndsAt (ausente = sem data de fim). Toda ação é gravada no
  // log de admin.
  Future<void> setXpEvent({
    required int multiplier,
    required DateTime startsAt,
    DateTime? endsAt,
    required String mode,
  }) async {
    assert(multiplier == 2 || multiplier == 3);
    await _configDoc.set(
      {
        'xpEventEnabled': true,
        'xpEventMultiplier': multiplier,
        'xpEventStartsAt': Timestamp.fromDate(startsAt),
        'xpEventEndsAt':
            endsAt == null ? FieldValue.delete() : Timestamp.fromDate(endsAt),
      },
      SetOptions(merge: true),
    );
    await _log('xp_event_on', 'global', extra: {
      'multiplier': multiplier,
      'mode': mode,
      'startsAt': startsAt.toIso8601String(),
      'endsAt': endsAt?.toIso8601String(),
    });
  }

  Future<void> clearXpEvent() async {
    await _configDoc.set(
      {'xpEventEnabled': false},
      SetOptions(merge: true),
    );
    await _log('xp_event_off', 'global');
  }

  // ── Barra de anúncios (Home) ────────────────────────────────────
  // adsBarMode: 'admob' | 'partner' | 'off'.
  // Quando 'partner', usa adsPartnerName/adsPartnerImageUrl/adsPartnerLinkUrl.
  Future<void> setAdsBarMode(String mode) async {
    assert(['admob', 'partner', 'off'].contains(mode));
    await _configDoc.set(
      {'adsBarMode': mode},
      SetOptions(merge: true),
    );
    await _log('ads_bar_mode_changed', 'global', extra: {'mode': mode});
  }

  Future<void> setAdsPartner({
    required String name,
    required String imageUrl,
    String linkUrl = '',
  }) async {
    await _configDoc.set(
      {
        'adsPartnerName': name,
        'adsPartnerImageUrl': imageUrl,
        'adsPartnerLinkUrl': linkUrl,
      },
      SetOptions(merge: true),
    );
    await _log('ads_partner_updated', 'global', extra: {'name': name});
  }

  // ── Anúncios do portal (site) ───────────────────────────────────
  // Documento app_config/portal_ads, com um mapa por espaço do site:
  // top | feed | side | article | footer →
  //   { enabled: bool, name: String, imageUrl: String, linkUrl: String }.
  // Quem lê é o portal (horizontenews.app.br); o app não usa estes campos.
  // Espaço ausente = o portal usa o banner de parceria padrão (acima);
  // espaço salvo como desativado = nada aparece naquele lugar.
  Stream<DocumentSnapshot<Map<String, dynamic>>> portalAdsStream() {
    return _db.collection('app_config').doc('portal_ads').snapshots();
  }

  Future<void> setPortalAdSlot({
    required String slot,
    required bool enabled,
    required String name,
    required String imageUrl,
    required String linkUrl,
  }) async {
    assert(['top', 'feed', 'side', 'article', 'footer'].contains(slot));
    await _db.collection('app_config').doc('portal_ads').set(
      {
        slot: {
          'enabled': enabled,
          'name': name,
          'imageUrl': imageUrl,
          'linkUrl': linkUrl,
        },
      },
      SetOptions(merge: true),
    );
    await _log('portal_ad_updated', slot, extra: {
      'enabled': enabled,
      'name': name,
    });
  }

  // ── Gerenciamento de admins ─────────────────────────────────────
  Stream<QuerySnapshot<Map<String, dynamic>>> adminsStream() {
    return _admins.snapshots();
  }

  /// Adiciona um admin pelo UID do Firebase Auth dele (o app não tem
  /// busca de usuário por e-mail no client, então o admin precisa
  /// pegar o UID da pessoa — ex.: na aba Usuários do painel).
  Future<void> addAdmin({
    required String uid,
    required String addedByName,
    String role = 'admin',
    String? label,
  }) async {
    await _admins.doc(uid).set({
      'role': role,
      'label': label ?? '',
      'addedAt': FieldValue.serverTimestamp(),
      'addedByName': addedByName,
    });
    await _log('admin_added', uid, extra: {'role': role});
  }

  Future<void> removeAdmin(String uid) async {
    await _admins.doc(uid).delete();
    await _log('admin_removed', uid);
  }

  Future<void> _log(
    String action,
    String targetId, {
    Map<String, dynamic>? extra,
  }) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      await _db.collection('admin_logs').add({
        'adminUid': user.uid,
        'adminName': user.displayName ?? user.email ?? 'Admin',
        'action': action,
        'targetId': targetId,
        'targetType': 'config',
        'timestamp': FieldValue.serverTimestamp(),
        ...?extra,
      });
    } catch (_) {}
  }
}