
cmake_minimum_required(VERSION 3.22.1)

set(RNNOISE_DIR ${CMAKE_CURRENT_SOURCE_DIR}/third_party/rnnoise)

add_library(
    rnnoise
    STATIC
    ${RNNOISE_DIR}/src/denoise.c
    ${RNNOISE_DIR}/src/rnn.c
    ${RNNOISE_DIR}/src/pitch.c
    ${RNNOISE_DIR}/src/kiss_fft.c
    ${RNNOISE_DIR}/src/celt_lpc.c
    ${RNNOISE_DIR}/src/nnet.c
    ${RNNOISE_DIR}/src/nnet_default.c
    ${RNNOISE_DIR}/src/parse_lpcnet_weights.c
    ${CMAKE_CURRENT_SOURCE_DIR}/rnnoise_model/rnnoise_data.c
    ${RNNOISE_DIR}/src/rnnoise_tables.c
)

target_include_directories(
    rnnoise
    PUBLIC ${RNNOISE_DIR}/include
    PRIVATE ${RNNOISE_DIR}/src
)

add_library(
    hearingassist-audio
    SHARED
    audio_engine.cpp
)

find_package(oboe REQUIRED CONFIG)

target_link_libraries(
    hearingassist-audio
    oboe::oboe
    rnnoise
    log
    m
)
