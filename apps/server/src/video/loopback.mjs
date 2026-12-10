// Loaded first in a render (remotion-render.mjs): every server in it listens on this computer's
// own loopback address, whatever host it asks for. macOS's sandbox cannot do this for it: when a
// program listens, "localhost" there also stands for every address, so a page server listening on
// all of them could be reached from the network. Remotion's servers are all this process's.
import net from 'node:net'

const listen = net.Server.prototype.listen
/** A host that means every address of the computer. */
const anywhere = (host) => host == null || host === '' || host === '::' || host === '0.0.0.0'
const loopback = (host) => (host === '::' ? '::1' : '127.0.0.1')

net.Server.prototype.listen = function (...args) {
  const [first] = args
  if (typeof first === 'number' || (typeof first === 'string' && /^\d+$/.test(first))) {
    // listen(port[, host][, backlog][, callback])
    if (typeof args[1] === 'string') {
      if (anywhere(args[1])) args[1] = loopback(args[1])
    } else args.splice(1, 0, '127.0.0.1')
  } else if (first && typeof first === 'object' && !first.path && first.fd == null && !first._handle && !(first instanceof net.Server) && !(first instanceof net.Socket)) {
    // listen(options[, callback]), with a port rather than a socket file or a handle.
    if (anywhere(first.host)) args[0] = { ...first, host: loopback(first.host) }
  } else if (first === undefined || typeof first === 'function') {
    // listen([callback]): any free port, on every address.
    args.unshift(0, '127.0.0.1')
  }
  return listen.apply(this, args)
}
