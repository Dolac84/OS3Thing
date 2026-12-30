package com.os3thing.mediahelper

/**
 * Append-only list of assistant replies with a monotonic id, so the Car Thing
 * can poll GET /os3/replies?since=<id> and only get what is new. In memory
 * only; the log is a live view, not a history (capped).
 */
class Os3ReplyStore(private val cap: Int = 200) {
    private val lock = Any()
    private val items = ArrayList<Os3Reply>()
    private var nextId = 1L

    fun add(role: String, text: String, via: String, nowMs: Long = System.currentTimeMillis()): Os3Reply {
        synchronized(lock) {
            val r = Os3Reply(nextId++, role, text, nowMs, via)
            items.add(r)
            while (items.size > cap) items.removeAt(0)
            return r
        }
    }

    fun since(afterId: Long): List<Os3Reply> = synchronized(lock) {
        items.filter { it.id > afterId }
    }

    fun latestId(): Long = synchronized(lock) { if (items.isEmpty()) 0L else items.last().id }

    fun clear() = synchronized(lock) { items.clear() }
}
