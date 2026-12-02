import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';

/// Reserva de ID de usuário (@username).
///
/// Cada ID é um documento `usernames/{id}` (id em minúsculas) com `uid` do
/// dono. Isso permite:
///  • checar disponibilidade ANTES de existir conta (um `get` público de um
///    único documento, sem expor `users_xp`);
///  • garantir unicidade de verdade: `create` falha se o documento já existe,
///    mesmo com dois cadastros simultâneos.
class UsernameService {
  UsernameService._();

  static final _valid = RegExp(r'^[a-z0-9_]{3,20}$');
  static FirebaseFirestore get _db => FirebaseFirestore.instance;

  static bool isValid(String username) => _valid.hasMatch(username);

  static DocumentReference<Map<String, dynamic>> ref(String username) =>
      _db.collection('usernames').doc(username.toLowerCase());

  /// true = livre (ou já é do próprio usuário logado). Lança exceção se a
  /// consulta falhar — quem chama deve mostrar o erro, nunca engolir.
  static Future<bool> isAvailable(String username) async {
    final snap = await ref(username).get();
    if (!snap.exists) return true;
    final owner = snap.data()?['uid'];
    final me = FirebaseAuth.instance.currentUser?.uid;
    return me != null && owner == me;
  }

  /// Adiciona a reserva a um batch (falha o batch inteiro se já existir).
  static void reserve(WriteBatch batch, String username, String uid) {
    batch.set(ref(username), {
      'uid': uid,
      'createdAt': FieldValue.serverTimestamp(),
    });
  }

  /// Libera a reserva (no-op se não existir).
  static void release(WriteBatch batch, String username) {
    batch.delete(ref(username));
  }

  // Usuários antigos não têm reserva. Cria uma vez por sessão, em silêncio.
  static String? _migratedFor;

  static Future<void> ensureReserved(String uid, String? username) async {
    if (username == null) return;
    // Contas antigas podem ter o ID salvo com maiúsculas (ex: "HorizonteNews").
    // A reserva é sempre em minúsculas, então normaliza ANTES de validar;
    // senão o ID antigo nunca era reservado e aparecia como "disponível".
    final id = username.trim().toLowerCase();
    if (!isValid(id)) return;
    final key = '$uid:$id';
    if (_migratedFor == key) return;
    _migratedFor = key;
    try {
      final r = ref(id);
      final snap = await r.get();
      if (snap.exists) return;
      await r.set({
        'uid': uid,
        'createdAt': FieldValue.serverTimestamp(),
      });
    } catch (_) {
      // Já tomado por outro, offline etc. — tenta de novo na próxima sessão.
      _migratedFor = null;
    }
  }
}