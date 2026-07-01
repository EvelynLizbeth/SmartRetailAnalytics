from dotenv import load_dotenv
load_dotenv()

from google.adk.runners import InMemoryRunner
from agents.orchestrator_agent import orchestrator_agent
from google.genai import types

runner = InMemoryRunner(agent=orchestrator_agent)

# crear sesión (una sola vez)
runner.session_service.create_session_sync(
    app_name=runner.app_name,
    user_id="user",
    session_id="s1"
)

# 👇 pedir input por consola
query = input("Escribe tu consulta SQL en lenguaje natural: ")

message = types.Content(
    role="user",
    parts=[types.Part(text=query)]
)

final_result = None

for event in runner.run(
    user_id="user",
    session_id="s1",
    new_message=message
):
    # capturamos SOLO lo importante
    if event.actions and event.actions.state_delta:
        if "execution_result" in event.actions.state_delta:
            final_result = event.actions.state_delta["execution_result"]

print("\n========== RESULTADO FINAL ==========")
print(final_result)