# SaludNexa Perú - Infraestructura como código

Plataforma web para gestionar citas médicas y dar atención a distancia a pacientes que no consiguen una cita a tiempo. Este repositorio contiene la infraestructura en AWS (Terraform), la API, la página web, las Lambdas y el pipeline que lo despliega todo.

## 1. Descripción del proyecto

SaludNexa Perú atiende un problema concreto: conseguir una cita médica a tiempo es difícil, y eso genera largas esperas, canales de atención saturados y traslados innecesarios, sobre todo para quienes viven lejos de un establecimiento de salud. La solución es una plataforma transaccional de uso web, desde computadoras y celulares, pensada para pacientes, médicos y personal gerencial.

El contexto inicial son las regiones de La Libertad, Cajamarca y Lambayeque. La plataforma cubre la gestión de citas, el pago de las consultas, los recordatorios y avisos por correo y mensaje de texto, la videoconsulta y el chat entre paciente y médico, además de una priorización que ordena la atención según la urgencia de cada caso.

El crecimiento previsto es fuerte y escalonado: el lanzamiento parte de 6 000 a 8 000 usuarios y la meta es llegar a unos 2 091 000. La demanda se concentra en el horario de atención, de 9 a. m. a 9 p. m.

## 2. Atributos de calidad priorizados

**Disponibilidad.** Una caída en el horario de atención puede cortar una videoconsulta a la mitad, impedir un pago o dejar al paciente sin forma de comunicarse con su médico. Por eso los servicios críticos tienen una meta mínima de 99,9 % de disponibilidad mensual, y la arquitectura evita depender de una sola zona, de una sola instancia o de un servicio externo.

**Escalabilidad.** La demanda va a crecer mucho y se concentra en una sola franja del día. Dimensionar todo para el pico desperdicia recursos y dimensionar solo para el inicio deja al sistema corto. La capacidad se ajusta sola a la demanda para no responder lento en hora pico, no rechazar pacientes y no pagar de más.

### Objetivos de servicio

| Métrica | Objetivo |
| --- | --- |
| Disponibilidad | 99,9 % en los servicios críticos (citas, usuarios, pagos y teleconsulta) de 9 a. m. a 9 p. m.; 99,5 % en chat y notificaciones |
| Continuidad | La caída de una zona afecta como máximo al 5 % de las sesiones; una consulta se reconecta en menos de 10 s; los despliegues no interrumpen la atención |
| Tiempo de respuesta | API (p95 < 500 ms) con 180 a 400 usuarios simultáneos; operaciones críticas (p95 < 2 s); pagos (p95 < 5 s); chat (p95 < 1 s); audio y video (p95 ≤ 300 ms) |
| Escalamiento | Capacidad nueva en menos de 5 minutos cuando la carga supera el 60 %; CPU por debajo del 70 % en hora pico; cada instancia nueva lista en menos de 90 s |
| Capacidad | 100 videoconsultas simultáneas, 500 mensajes por minuto (espera máxima de 30 s en cola) y 100 inicios de sesión por segundo a las 9 a. m. |
| Errores | Errores 5xx ≤ 0,1 % de las solicitudes del mes; pérdida de mensajes ≤ 0,01 % |

## 3. Diagrama de arquitectura en AWS

![Arquitectura de SaludNexa Perú en AWS](docs/arquitectura-aws.png)

Todo se despliega en la región `us-east-1` (Virginia del Norte), repartido en dos zonas de disponibilidad (`us-east-1a` y `us-east-1b`).

## 4. Componentes principales

| Componente | Para qué lo usamos | Atributo |
| --- | --- | --- |
| CloudFront + S3 | Entrega la página desde puntos cercanos al usuario y sigue sirviendo la copia guardada si el origen falla un momento. Una función quita `/api` antes de pasar las llamadas al ALB | Escalabilidad y disponibilidad |
| Route 53, ACM y WAF | Dominio propio con HTTPS y un firewall con reglas administradas y límite de solicitudes por IP | Disponibilidad |
| Application Load Balancer | Reparte las solicitudes entre las dos zonas y deja de enviar tráfico a la que falla | Disponibilidad |
| ECS con Fargate | Ejecuta los cuatro servicios de la API, con más copias cuando sube la demanda y al menos una por zona en prod | Escalabilidad y disponibilidad |
| RDS PostgreSQL Multi-AZ | Guarda citas, usuarios y pagos; si la base principal cae, la copia de la otra zona toma su lugar | Disponibilidad |
| SNS, SQS y Lambdas | Desacoplan los avisos y la priorización: las citas se confirman aunque los avisos se procesen después, y nada se pierde si un proceso falla | Escalabilidad y disponibilidad |
| Amazon Chime SDK | Videoconsulta administrada por AWS, sin servidores de video propios | Escalabilidad y disponibilidad |
| API Gateway WebSocket, Lambda y DynamoDB | Chat en tiempo real entre paciente y médico | Escalabilidad |
| Cognito | Inicio de sesión con los grupos `paciente`, `medico` y `gerencia` | Seguridad |

Los cuatro servicios de ECS usan la misma imagen de la API, escuchan en el puerto `8000` y usan `/health` como health check del ALB:

| Servicio | Rutas en el ALB | CPU | Memoria | Tareas mínimas (dev / prod) | Tareas máximas |
| --- | --- | --- | --- | --- | --- |
| `citas-svc` | `/citas*` | 512 | 1024 | 1 / 2 | 6 |
| `usuarios-svc` | `/usuarios*`, `/medicos*`, `/especialidades`, `/regiones`, `/docs*` | 512 | 1024 | 1 / 2 | 4 |
| `pagos-svc` | `/pagos*` | 512 | 1024 | 1 / 2 | 4 |
| `teleconsulta-svc` | `/teleconsulta*` | 512 | 1024 | 1 / 2 | 4 |

## 5. Estructura del repositorio

```text
.
├── .github/workflows/
│   ├── validacion-pull-requests.yml   # Checks de cada pull request
│   ├── despliegue-development.yml     # Merge a development → despliega dev
│   ├── despliegue-produccion.yml      # Merge a main → despliega prod
│   ├── desplegar.yml                  # Flujo reutilizable que hace el despliegue
│   └── destruir.yml                   # Destruye un ambiente a mano, con confirmación
├── iac/
│   ├── bootstrap/                     # Estado remoto, roles OIDC, dominio y secretos (no se destruye)
│   │   └── politicas/                 # Permisos mínimos del rol de despliegue
│   ├── envs/
│   │   ├── dev/                       # Ambiente de desarrollo
│   │   └── prod/                      # Ambiente de producción
│   └── modules/
│       ├── network/                   # VPC, subredes por zona, NAT y VPC endpoints
│       ├── security/                  # Security groups
│       ├── iam/                       # Roles de ECS
│       ├── ecr/                       # Repositorio de la imagen de la API
│       ├── ecs/                       # Clúster, servicios y autoescalado
│       ├── alb/                       # Balanceador y reglas por ruta
│       ├── data/                      # RDS PostgreSQL y tablas de DynamoDB
│       ├── messaging/                 # SNS, SQS, Lambdas de avisos y priorización, Scheduler y SES
│       ├── realtime/                  # Chat (API Gateway WebSocket) y permisos de Chime
│       ├── auth/                      # Cognito y AWS Backup
│       ├── edge/                      # CloudFront, S3 de la página y WAF
│       └── monitoring/                # KMS, alertas y dashboard
├── backend/                           # API (Node.js + Express)
│   ├── src/                           # Código de la API y rutas
│   ├── bd/migraciones/                # Cambios del esquema
│   ├── bd/semillas/                   # Datos demo
│   └── pruebas/
├── frontend/                          # Página web (React + Vite)
│   └── src/pantallas/
├── lambdas/                           # Lambdas de chat, avisos y priorización
│   └── pruebas/
├── docs/
│   └── arquitectura-aws.png           # Diagrama de la arquitectura
├── docker-compose.yml                 # Base de datos y API en local
├── .checkov.yaml
└── README.md
```

## 6. Ambientes

Los dos ambientes usan los mismos módulos y el mismo flujo de despliegue. Lo que cambia es cuánto de la disponibilidad se paga en cada uno:

| | `dev` | `prod` |
| --- | --- | --- |
| Rama que lo despliega | `development` | `main` |
| Dirección | `dev.saludnexa.dpdns.org` | `saludnexa.dpdns.org` |
| NAT Gateway | 1 | 1 por zona |
| RDS | Una sola zona | Multi-AZ |
| VPC endpoints de interfaz | No | Sí |
| Tareas mínimas por servicio | 1 | 2 |
| SMS en los avisos | No | Sí |
| Retención de logs | 14 días | 30 días |
| Costo mensual estimado (Infracost) | ~150 USD | ~312 USD |

En dev aceptamos menos redundancia porque solo sirve para probar los cambios; prod paga por resistir la caída de una zona.

## 7. Pipeline de despliegue

El pipeline usa GitHub Actions y entra a AWS con OIDC, así que no hay llaves de AWS guardadas en el repositorio. Cada ambiente tiene su propio estado de Terraform en S3, cifrado y con bloqueo.

### Validación de los pull requests

Cada pull request hacia `development` o `main` ejecuta `validacion-pull-requests.yml`. Ningún job toca AWS:

| Job | Qué revisa |
| --- | --- |
| `validar-terraform` | Formato de todo `iac/` y `terraform validate` en `envs/dev`, `envs/prod` y `bootstrap`, sin backend |
| `pruebas-lambdas` | Pruebas de las Lambdas |
| `pruebas-backend` | Pruebas de la API contra un PostgreSQL real con el esquema y los datos demo |
| `construir-frontend` | Que la página compile |
| `auditar-dependencias` | Vulnerabilidades altas o críticas en las dependencias de `backend`, `lambdas` y `frontend` |
| `checkov` | Configuraciones inseguras en `iac/` |
| `infracost` | Comenta en el pull request cuánto cambia el costo mensual de cada ambiente |

Las ramas `development` y `main` exigen pull request con una aprobación y los checks en verde (todos menos Infracost, que es informativo).

### Despliegue

Al fusionar en `development` se despliega dev; al fusionar en `main`, prod. Solo se despliega si el cambio toca `iac/` (salvo el bootstrap), `backend/`, `frontend/`, `lambdas/` o los workflows de despliegue. Ambos llaman a `desplegar.yml`, que en un solo job:

1. Asume el rol del ambiente con OIDC e inicializa el estado en S3.
2. Crea el repositorio de ECR y sube la imagen de la API con el SHA del commit como etiqueta.
3. Genera el plan de Terraform y lo aplica.
4. Compila la página con los datos de Cognito del ambiente, la sube a S3 y limpia la caché de CloudFront.
5. Crea los usuarios demo en Cognito.
6. Corre las migraciones y la semilla de la base como una tarea de ECS dentro de la VPC, porque la RDS está en una subred privada.

El despliegue de dev es inmediato. El de prod espera la aprobación de otra persona del equipo en el ambiente `prod` de GitHub.

### Destruir un ambiente

`destruir.yml` se lanza a mano desde la rama del ambiente (`development` para dev, `main` para prod). Pide escribir el nombre del ambiente para confirmar y ejecuta `terraform destroy`. El bootstrap no se toca.

### Bootstrap

`iac/bootstrap` lo aplica un administrador una sola vez por cuenta y nunca se destruye. Crea el bucket del estado, el rol de despliegue de cada ambiente (`saludnexa-github-deploy-dev` y `-prod`) con sus permisos mínimos, el grupo del equipo, la zona de Route 53 con su certificado de ACM y los secretos de Mercado Pago de cada ambiente.

| Estado | Configuración |
| --- | --- |
| `saludnexa/dev/terraform.tfstate` | `iac/envs/dev` |
| `saludnexa/prod/terraform.tfstate` | `iac/envs/prod` |
| `bootstrap/terraform.tfstate` | `iac/bootstrap` |

## 8. Variables y secretos

Variables de cada ambiente de GitHub (`dev` y `prod`), en Settings → Environments:

| Variable | Valor |
| --- | --- |
| `AWS_REGION` | `us-east-1` |
| `AWS_ROLE_ARN` | `arn:aws:iam::<cuenta>:role/saludnexa-github-deploy-<ambiente>` (salida `github_deploy_role_arns` del bootstrap) |
| `TF_STATE_BUCKET` | Salida `state_bucket` del bootstrap |
| `TF_STATE_REGION` | Salida `state_region` del bootstrap |
| `SENDER_EMAIL` | Remitente de los avisos por correo (SES) |
| `TEST_EMAILS` | Lista JSON de destinatarios verificados en SES, por ejemplo `["destino@ejemplo.com"]` |
| `VITE_MP_CLAVE_PUBLICA` | Clave pública de Mercado Pago (no es secreta: va en el navegador) |

Secretos de GitHub:

| Secreto | Dónde | Uso |
| --- | --- | --- |
| `CLAVE_USUARIOS_DEMO` | Ambientes `dev` y `prod` | Contraseña de los usuarios demo de Cognito: `••••••••` |
| `INFRACOST_API_KEY` | Repositorio | Clave de Infracost para estimar el costo: `••••••••` |

Secretos en AWS Secrets Manager (nunca en el repositorio, en `tfvars` ni en el estado):

| Secreto | Uso |
| --- | --- |
| `saludnexa/<ambiente>/mercadopago` | Token de acceso de Mercado Pago; lo crea el bootstrap y lo carga el administrador |
| Contraseña de RDS | La administra RDS |
| Clave del chat | Firma los pases del chat; la crea el módulo `realtime` |

## 9. Pruebas

Además de las pruebas automáticas que corren en cada pull request, el sistema se probó de punta a punta sobre prod con los usuarios demo: inicio de sesión, búsqueda de médicos, reserva de una videoconsulta, bloqueo de la sala antes de la hora y videoconsulta con chat entre paciente y médico.

Para correr las pruebas en local:

```bash
docker compose up -d bd
(cd lambdas && npm ci && npm test)
(cd backend && npm ci && npm test)
(cd frontend && npm ci && VITE_MODO_PAGOS=simulado npm run build)
```
