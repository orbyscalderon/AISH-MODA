import { Link } from 'react-router-dom'

export function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
        <strong className="font-semibold">Aviso:</strong> Este documento es una plantilla de referencia y debe ser
        revisado por un abogado antes de publicarse, ajustándolo a la legislación de tu país.
      </div>

      <h1 className="mt-8 font-display text-3xl text-ink-900">Política de privacidad</h1>
      <p className="mt-2 text-sm text-ink-500">Última actualización: 6 de septiembre de 2026</p>

      <div className="mt-8 space-y-8 text-sm leading-relaxed text-ink-600">
        <section>
          <h2 className="font-display text-lg text-ink-900">1. Responsable del tratamiento</h2>
          <p className="mt-2">
            <strong className="font-semibold">OCA HOLDING GROUP, LLC</strong>, una compañía de responsabilidad
            limitada (LLC) constituida bajo las leyes del Estado de Wyoming, Estados Unidos, con domicilio en 30 N
            Gould St, STE R, Sheridan, WY 82801, USA, y operadora de AISH, es responsable del tratamiento de los
            datos personales que recopilamos a través de este Sitio. Puedes contactarnos en{' '}
            <a href="mailto:legal@aishmoda.com" className="text-blush-600 hover:underline">legal@aishmoda.com</a>{' '}
            para cualquier consulta sobre esta política.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">2. Datos que recopilamos</h2>
          <p className="mt-2">Recopilamos los siguientes datos cuando usas el Sitio:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li><span className="font-medium text-ink-800">Datos de cuenta:</span> correo electrónico, contraseña (almacenada de forma cifrada) y, opcionalmente, nombre completo.</li>
            <li><span className="font-medium text-ink-800">Dirección de envío:</span> nombre, teléfono, dirección, ciudad, estado, código postal y país que ingresas al finalizar una compra.</li>
            <li><span className="font-medium text-ink-800">Historial de pedidos:</span> productos comprados, montos, estado del pedido y comunicaciones relacionadas.</li>
            <li><span className="font-medium text-ink-800">Datos técnicos:</span> información almacenada localmente en tu navegador para mantener tu sesión y el contenido de tu carrito.</li>
          </ul>
          <p className="mt-2">
            No almacenamos los datos completos de tu tarjeta de pago; estos son procesados directamente por Stripe.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">3. Cookies y almacenamiento local</h2>
          <p className="mt-2">
            El Sitio utiliza el almacenamiento local del navegador (localStorage) para recordar el contenido de tu
            carrito de compras y mantener tu sesión iniciada mediante un token de acceso. Estos datos se guardan en
            tu propio dispositivo y puedes borrarlos en cualquier momento desde la configuración de tu navegador,
            aunque esto puede cerrar tu sesión o vaciar tu carrito.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">4. Finalidad del tratamiento</h2>
          <p className="mt-2">Usamos tus datos para:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Gestionar tu cuenta y autenticarte de forma segura.</li>
            <li>Procesar y dar seguimiento a tus pedidos, incluyendo envíos, cancelaciones y reembolsos.</li>
            <li>Comunicarnos contigo sobre el estado de tu pedido o tu cuenta (por ejemplo, confirmación de correo o restablecimiento de contraseña).</li>
            <li>Prevenir fraudes y proteger la seguridad del Sitio.</li>
            <li>Cumplir con obligaciones legales y fiscales.</li>
          </ul>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">5. Con quién compartimos tus datos</h2>
          <p className="mt-2">Compartimos datos personales únicamente con terceros necesarios para operar el Sitio:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li><span className="font-medium text-ink-800">Stripe</span>, para procesar pagos y reembolsos de forma segura.</li>
            <li><span className="font-medium text-ink-800">Proveedores de productos</span> (por ejemplo, AliExpress, Amazon, Shein, eBay), a quienes se les proporciona la información de envío estrictamente necesaria para hacer llegar tu pedido.</li>
            <li>Proveedores de infraestructura y correo electrónico que nos ayudan a operar el Sitio y enviarte comunicaciones transaccionales.</li>
          </ul>
          <p className="mt-2">No vendemos tus datos personales a terceros con fines publicitarios.</p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">6. Conservación de datos</h2>
          <p className="mt-2">
            Conservamos tus datos mientras mantengas una cuenta activa en el Sitio y, posteriormente, durante el
            plazo necesario para cumplir obligaciones legales, contables o fiscales, o para resolver disputas.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">7. Tus derechos</h2>
          <p className="mt-2">
            Dependiendo de la legislación de tu país, puedes tener derecho a acceder, rectificar, eliminar, limitar
            u oponerte al tratamiento de tus datos personales, así como a la portabilidad de los mismos. Puedes
            ejercer estos derechos escribiéndonos a través de los canales de contacto del Sitio.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">8. Seguridad</h2>
          <p className="mt-2">
            Aplicamos medidas técnicas y organizativas razonables para proteger tus datos personales contra accesos
            no autorizados, pérdida o alteración. Sin embargo, ningún sistema es completamente infalible y no podemos
            garantizar una seguridad absoluta.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">9. Cambios a esta política</h2>
          <p className="mt-2">
            Podemos actualizar esta Política de Privacidad ocasionalmente. Publicaremos la versión vigente en esta
            misma página junto con la fecha de última actualización.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-ink-900">10. Contacto</h2>
          <p className="mt-2">
            Si tienes preguntas sobre esta Política de Privacidad o el tratamiento de tus datos, contáctanos en{' '}
            <a href="mailto:legal@aishmoda.com" className="text-blush-600 hover:underline">legal@aishmoda.com</a>, o
            por correo postal a OCA HOLDING GROUP, LLC, 30 N Gould St, STE R, Sheridan, WY 82801, USA.
          </p>
        </section>
      </div>

      <p className="mt-10 text-center text-sm text-ink-500">
        <Link to="/" className="font-medium text-blush-600 hover:underline">
          Volver al inicio
        </Link>
      </p>
    </div>
  )
}
